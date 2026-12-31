import { summary } from "./meter";
import { unified } from "./edge";
import { Fault } from "./frames";
import { HttpException } from "@nestjs/common";
import { ValidateIf } from "class-validator";
import { Flows } from "./flows";
import { IsInt, Min, Max } from "class-validator";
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
class StartFlow {
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(["manual", "graph"])
  engine?: "manual" | "graph";
  @Matches(/^O[0-9]{3}$/) orderId!: string;
  @IsIn(["track", "damage"]) goal!: "track" | "damage";
}
class DecisionDto {
  @IsIn(["approved", "rejected"]) decision!: "approved" | "rejected";
}
class ReviewFlow extends DecisionDto {
  @IsInt() @Min(0) @Max(2147483647) rev!: number;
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
    private readonly flows: Flows,
    private readonly store: Store,
    private readonly inference: Inference,
    private readonly knowledge: Knowledge,
  ) {}
  @Allow("submit")
  @Post("flows")
  @HttpCode(202)
  startFlow(
    @Current() p: Profile,
    @Headers("idempotency-key") id: string,
    @Body() input: StartFlow,
  ) {
    if (typeof id !== "string" || !pattern.test(id))
      throw new BadRequestException();
    return this.flows.start(p, id, input.orderId, input.goal, input.engine);
  }
  @Allow("read")
  @Get("flows/:id")
  viewFlow(@Current() p: Profile, @Param() path: RunParams) {
    return this.flows.view(p, path.id);
  }
  @Allow("decide")
  @Post("flows/:id/decision")
  @HttpCode(200)
  reviewFlow(
    @Current() p: Profile,
    @Param() path: RunParams,
    @Body() input: ReviewFlow,
  ) {
    return this.flows.decide(p, path.id, input.rev, input.decision);
  }
  @Allow("overview")
  @Get("model-usage")
  async usage(@Current() p: Profile) {
    if (!unified) throw new NotFoundException();
    return {
      day: "UTC",
      currency: "training-nanos",
      rows: await within(this.store.db, p.tenant, (q) => summary(q, p.tenant)),
    };
  }
  private async lookup(tenant: string, question: string) {
    try {
      return await this.knowledge.search(tenant, question);
    } catch (e) {
      throw new HttpException(
        "retrieval unavailable",
        e instanceof Fault ? e.status : 502,
      );
    }
  }
  @Allow("read")
  @Post("knowledge/search")
  @HttpCode(200)
  async search(@Current() p: Profile, @Body() input: SearchDto) {
    if (!this.knowledge.enabled) throw new NotFoundException();
    const { version, evidence } = await this.lookup(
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
      const result = await this.lookup(p.tenant, context.subject);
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
      this.inference.stream(
        { tenant: p.tenant, ...context, route: input.route },
        sink,
        signal,
      ),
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
  providers: [AccessGuard, Flows],
  controllers: [DeskController, HealthController],
})
export class HttpModule {}
