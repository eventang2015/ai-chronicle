import "reflect-metadata";
import {
  Controller,
  Module,
  Body,
  Post,
  Get,
  Res,
  Headers,
  ServiceUnavailableException,
  ValidationPipe,
  HttpException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
} from "class-validator";
import type { ServerResponse } from "node:http";
import { routes, relay, Fault, type Route } from "./frames";
import { Router, endpoints } from "./router";
import { Unified } from "./unified";
import { PgMeter, unmetered } from "./meter";
import { settings, HttpProviders } from "./providers";
import { postgres } from "./db";
import { unified } from "./edge";
class Generate {
  @IsOptional() @IsBoolean() plan?: boolean;
  @IsString() @Length(1, 128) subject!: string;
  @IsString() @Length(1, 256) manual!: string;
  @IsIn(routes) route!: Route;
}
class Embed {
  @IsString() @Length(1, 512) text!: string;
  @IsBoolean() isQuery!: boolean;
  @IsString() @Length(1, 140) space!: string;
}
class Rerank {
  @IsString() @Length(1, 256) query!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @Length(1, 512, { each: true })
  documents!: string[];
  @IsString() @Length(1, 80) profile!: string;
}
function identity(h: Record<string, string>) {
  if (!unified) return undefined;
  if (
    !h["x-desk-key"] ||
    h["x-desk-key"] !== process.env.DESK_EDGE_KEY ||
    !["A", "B"].includes(h["x-desk-tenant"])
  )
    throw new ForbiddenException();
  return h["x-desk-tenant"];
}
async function encoded<T>(
  headers: Record<string, string>,
  run: (tenant: string) => Promise<T>,
) {
  const tenant = identity(headers);
  if (!tenant) throw new NotFoundException();
  try {
    return await run(tenant);
  } catch (e) {
    throw new HttpException(
      "encoder unavailable",
      e instanceof Fault ? e.status : 502,
    );
  }
}
@Controller()
class ModelController {
  constructor(
    private readonly router: Router,
    private readonly service: Unified,
  ) {}
  @Post("generate") async generate(
    @Body() p: Generate,
    @Res() res: ServerResponse,
    @Headers() h: Record<string, string>,
  ) {
    const tenant = identity(h);
    await relay(res, (sink, signal) =>
      this.service.generate({ ...p, tenant }, sink, signal),
    );
  }
  @Post("embed") embed(@Body() b: Embed, @Headers() h: Record<string, string>) {
    return encoded(h, (t) => this.service.embed(t, b.text, b.isQuery, b.space));
  }
  @Post("rerank") rerank(
    @Body() b: Rerank,
    @Headers() h: Record<string, string>,
  ) {
    return encoded(h, (t) =>
      this.service.rerank(t, b.query, b.documents, b.profile),
    );
  }
  @Get("health") async health() {
    const up = await Promise.all(
      Object.values(endpoints).map((url) =>
        fetch(url + "/health", { signal: AbortSignal.timeout(1200) })
          .then(async (r) => {
            await r.body?.cancel();
            return r.ok;
          })
          .catch(() => false),
      ),
    );
    if (!up.some(Boolean)) throw new ServiceUnavailableException();
    return { up, ...this.router.slots.state() };
  }
}
@Module({
  controllers: [ModelController],
  providers: [
    { provide: Router, useFactory: () => new Router() },
    {
      provide: Unified,
      inject: [Router],
      useFactory: (router: Router) => {
        if (unified && (!process.env.DESK_METER || !process.env.DESK_EDGE_KEY))
          throw Error("missing gateway configuration");
        const cfg = settings(unified ? process.env : {});
        const meter = unified
          ? new PgMeter(
              postgres("db", process.env.DESK_METER!, ["A", "B"], "desk_meter"),
              Number(process.env.DESK_RPM),
              Number(process.env.DESK_DAILY_TOKENS),
            )
          : unmetered;
        return new Unified(router, cfg, new HttpProviders(cfg), meter);
      },
    },
  ],
})
class GatewayModule {}
async function main() {
  const app = await NestFactory.create(GatewayModule, {
    logger: ["error", "warn"],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.enableShutdownHooks();
  await app.listen(8081, "0.0.0.0");
}
void main();
