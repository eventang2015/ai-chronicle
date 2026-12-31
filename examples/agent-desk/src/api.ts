import {
  Body,
  Controller,
  ExecutionContext,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  Post,
  UseGuards,
  ValidationPipe,
  createParamDecorator,
  BadRequestException,
} from "@nestjs/common";
import { IsIn, Matches } from "class-validator";
import { Runs, RunsModule, Store, type Profile } from "./runs";
import { AccessGuard, Allow, type DeskRequest as Request } from "./access";
import { Header } from "@nestjs/common";
import { metrics } from "./monitor";
const Current = createParamDecorator(
  (_: unknown, c: ExecutionContext) =>
    c.switchToHttp().getRequest<Request>().profile,
);
const pattern = /^[a-zA-Z0-9-]{1,48}$/;
class SubmitDto {
  @Matches(/^T[1-9][0-9]{0,5}$/) ticket!: string;
}
class RunParams {
  @Matches(pattern) id!: string;
}
class DecisionDto {
  @IsIn(["approved", "rejected"]) decision!: "approved" | "rejected";
}
export const validation = () =>
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
@Controller("v1")
@UseGuards(AccessGuard)
class DeskController {
  constructor(private readonly runs: Runs) {}
  @Allow("submit")
  @Post("runs")
  @HttpCode(202)
  submit(
    @Current() p: Profile,
    @Headers("idempotency-key") id: string,
    @Body() input: SubmitDto,
  ) {
    if (typeof id !== "string" || !pattern.test(id))
      throw new BadRequestException("invalid Idempotency-Key");
    return this.runs.submit(p, id, input.ticket);
  }
  @Allow("read")
  @Get("runs/:id")
  view(@Current() p: Profile, @Param() path: RunParams) {
    return this.runs.view(p, path.id);
  }
  @Allow("decide")
  @Post("runs/:id/decision")
  @HttpCode(200)
  decide(
    @Current() p: Profile,
    @Param() path: RunParams,
    @Body() input: DecisionDto,
  ) {
    return this.runs.decide(p, path.id, input.decision);
  }
  @Allow("overview")
  @Get("metrics")
  @Header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
  async report(@Current() p: Profile) {
    return metrics(await this.runs.overview(p));
  }
  @Allow("overview")
  @Get("overview")
  overview(@Current() p: Profile) {
    return this.runs.overview(p);
  }
}
@Controller()
class HealthController {
  constructor(private readonly store: Store) {}
  @Get("live") live() {
    return { ok: true };
  }
  @Get("ready") async ready() {
    await this.store.db.transaction((q) => q("SELECT 1 FROM tenants LIMIT 1"));
    return { ok: true };
  }
}
@Module({
  imports: [RunsModule],
  providers: [AccessGuard],
  controllers: [DeskController, HealthController],
})
export class HttpModule {}
