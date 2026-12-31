import "reflect-metadata";
import {
  Controller,
  Module,
  Body,
  Post,
  Get,
  Res,
  ServiceUnavailableException,
  ValidationPipe,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsBoolean, IsOptional, IsIn, IsString, Length } from "class-validator";
import type { ServerResponse } from "node:http";
import { routes, relay, type Route } from "./frames";
import { Router, endpoints } from "./router";
class Generate {
  @IsOptional() @IsBoolean() plan?: boolean;
  @IsString() @Length(1, 128) subject!: string;
  @IsString() @Length(1, 256) manual!: string;
  @IsIn(routes) route!: Route;
}
@Controller()
class ModelController {
  constructor(private readonly router: Router) {}
  @Post("generate") async generate(
    @Body() p: Generate,
    @Res() res: ServerResponse,
  ) {
    await relay(res, (sink, signal) => this.router.run(p, sink, signal));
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
  providers: [{ provide: Router, useFactory: () => new Router() }],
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
