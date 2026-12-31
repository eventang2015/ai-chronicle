import { Knowledge } from "./retrieval";
import { Inference } from "./inference";
import "reflect-metadata";
import {
  DynamicModule,
  Global,
  Module,
  type INestApplicationContext,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AUTH, type AccessTokens } from "./access";
import { DB, embedded, postgres, type Database } from "./db";
import { BUS, LocalBus, RedisBus, type Bus } from "./transport";
import { Processor, Relay, ExecutionModule } from "./execution";
import { HttpModule, validation } from "./api";

@Global()
@Module({})
class Resources {
  static provide(
    db: Database,
    bus: Bus,
    tokens: AccessTokens | null = null,
  ): DynamicModule {
    return {
      module: Resources,
      providers: [
        { provide: AUTH, useValue: tokens },
        {
          provide: Inference,
          useValue: new Inference(
            Boolean(
              tokens && db.scopes && process.env.DESK_INFERENCE === "gateway",
            ),
          ),
        },
        {
          provide: Knowledge,
          useValue: new Knowledge(
            db,
            Boolean(
              tokens &&
              db.scopes &&
              process.env.DESK_RAG === "1" &&
              process.env.DESK_INFERENCE === "gateway",
            ),
          ),
        },
        { provide: DB, useValue: db },
        { provide: BUS, useValue: bus },
      ],
      exports: [DB, BUS, AUTH, Inference, Knowledge],
    };
  }
}
@Module({})
export class DeskModule {
  static register(
    db: Database,
    bus: Bus,
    tokens: AccessTokens | null = null,
  ): DynamicModule {
    if (db.scopes && !tokens) throw Error("JWT verifier required");
    return {
      module: DeskModule,
      imports: [
        Resources.provide(db, bus, tokens),
        ExecutionModule,
        HttpModule,
      ],
    };
  }
}
export function pump(app: INestApplicationContext, bus: Bus) {
  const processor = app.get(Processor),
    relay = app.get(Relay);
  bus.start((job) => processor.consume(job));
  let pending: Promise<void> | null = null;
  const timer = setInterval(() => {
    if (!pending)
      pending = relay
        .tick()
        .then(() => {})
        .catch(() =>
          console.warn(JSON.stringify({ event: "relay_unavailable" })),
        )
        .finally(() => {
          pending = null;
        });
  }, 250);
  return async () => {
    clearInterval(timer);
    await pending;
  };
}
export async function boot(
  mode: "local" | "api" | "worker",
  port: number,
  host: string,
) {
  const password = process.env.DESK_DB_PASSWORD;
  if (mode !== "local" && !password) throw Error("DESK_DB_PASSWORD required");
  const db = mode === "local" ? await embedded() : postgres("db", password!);
  const bus = mode === "worker" ? new RedisBus("redis") : new LocalBus();
  const root = DeskModule.register(db, bus);
  let app: INestApplicationContext | undefined;
  let stop = async () => {};
  async function close() {
    await stop();
    await app?.close();
    await bus.close();
    await db.close();
  }
  try {
    const opts = { logger: false as const, abortOnError: false };
    let url = "";
    if (mode === "worker") {
      app = await NestFactory.createApplicationContext(root, opts);
    } else {
      const http = await NestFactory.create(root, opts);
      app = http;
      http.useGlobalPipes(validation());
      await http.listen(port, host);
      url = await http.getUrl();
    }
    if (mode !== "api") stop = pump(app, bus);
    return { url, close };
  } catch (error) {
    await close();
    throw error;
  }
}
