import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Module,
  Param,
  Post,
  UnauthorizedException,
  UseGuards,
  ValidationPipe,
  createParamDecorator,
  BadRequestException,
} from "@nestjs/common";
import { IsIn, Matches } from "class-validator";
import { Runs, RunsModule, Store, type Profile } from "./runs";
const actors = new Map([
  ["alice", "A"],
  ["ann", "A"],
  ["bob", "B"],
  ["ben", "B"],
]);
type Request = { headers: Record<string, unknown>; profile: Profile };
@Injectable()
class DemoGuard implements CanActivate {
  canActivate(c: ExecutionContext) {
    // Local fixture selector only. Replace with verified identity before any public exposure.
    const req = c.switchToHttp().getRequest<Request>();
    const actor = req.headers["x-demo-user"];
    if (typeof actor !== "string" || !actors.has(actor))
      throw new UnauthorizedException();
    req.profile = { actor, tenant: actors.get(actor)! };
    return true;
  }
}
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
@UseGuards(DemoGuard)
class DeskController {
  constructor(private readonly runs: Runs) {}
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
  @Get("runs/:id")
  view(@Current() p: Profile, @Param() path: RunParams) {
    return this.runs.view(p, path.id);
  }
  @Post("runs/:id/decision")
  @HttpCode(200)
  decide(
    @Current() p: Profile,
    @Param() path: RunParams,
    @Body() input: DecisionDto,
  ) {
    return this.runs.decide(p, path.id, input.decision);
  }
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
  providers: [DemoGuard],
  controllers: [DeskController, HealthController],
})
export class HttpModule {}
