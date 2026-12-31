import { Knowledge } from "./retrieval";
import { UnprocessableEntityException } from "@nestjs/common";
import { Length, IsString } from "class-validator";
import { Res, NotFoundException } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import { routes, relay, type Route } from "./frames";
import { Inference } from "./inference";
import { within } from "./db";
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
class PreviewDto extends SubmitDto {
  @IsIn(routes) route!: Route;
}
class SearchDto {
  @IsString() @Length(1, 128) @Matches(/\S/) question!: string;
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
  constructor(
    private readonly runs: Runs,
    private readonly store: Store,
    private readonly inference: Inference,
    private readonly knowledge: Knowledge,
  ) {}
  @Allow("read")
  @Post("knowledge/search")
  @HttpCode(200)
  async search(@Current() p: Profile, @Body() input: SearchDto) {
    if (!this.knowledge.enabled) throw new NotFoundException();
    const { version, evidence } = await this.knowledge.search(
      p.tenant,
      input.question.trim(),
    );
    return { version, evidence, abstained: !evidence.length };
  }
  @Allow("submit")
  @Post("preview")
  async preview(
    @Current() p: Profile,
    @Body() input: PreviewDto,
    @Res() response: ServerResponse,
  ) {
    if (!this.inference.enabled) throw new NotFoundException();
    const [context] = await within(this.store.db, p.tenant, async (q) => {
      await this.store.authorize(q, p, "agent");
      return q<{ subject: string; manual: string }>(
        "SELECT t.subject,r.manual FROM tickets t JOIN releases r USING(tenant) WHERE t.tenant=$1 AND t.id=$2 AND r.active",
        [p.tenant, input.ticket],
      );
    });
    if (!context) throw new NotFoundException();
    if (this.knowledge.enabled) {
      const result = await this.knowledge.search(p.tenant, context.subject);
      if (!result.context)
        throw new UnprocessableEntityException("insufficient evidence");
      context.manual = result.context;
      response.setHeader("X-Knowledge-Snapshot", result.version);
      response.setHeader(
        "X-Knowledge-Refs",
        encodeURIComponent(JSON.stringify(result.evidence.map((x) => x.ref))),
      );
    }
    await relay(response, (sink, signal) =>
      this.inference.stream({ ...context, route: input.route }, sink, signal),
    );
  }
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
