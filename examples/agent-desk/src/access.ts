import {
  Inject,
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { createPublicKey } from "node:crypto";
import { Store, type Profile } from "./runs";
import { within } from "./db";

export const AUTH = Symbol("identity provider");
export const issuer = "desk-training",
  audience = "desk-api";
export class AccessTokens {
  private readonly jwt = new JwtService();
  private readonly key;
  constructor(publicPem: string) {
    this.key = createPublicKey(publicPem);
    if (
      this.key.asymmetricKeyType !== "rsa" ||
      (this.key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
    )
      throw Error("RSA public key required");
  }
  async read(header: unknown): Promise<Profile> {
    if (typeof header !== "string" || !/^Bearer [^\s]{1,4096}$/i.test(header))
      throw new UnauthorizedException();
    try {
      const c = await this.jwt.verifyAsync(header.slice(7), {
        publicKey: this.key.export({ type: "spki", format: "pem" }),
        algorithms: ["RS256"],
        issuer,
        audience,
        maxAge: "5m",
      });
      if (
        !Number.isSafeInteger(c.iat) ||
        c.iat > Math.floor(Date.now() / 1000) ||
        !Number.isSafeInteger(c.exp) ||
        c.exp <= c.iat ||
        c.exp - c.iat > 300 ||
        typeof c.sub !== "string" ||
        !/^[a-z][a-z0-9-]{0,47}$/.test(c.sub) ||
        !["A", "B"].includes(c.tid)
      )
        throw Error();
      return { actor: c.sub, tenant: c.tid };
    } catch {
      throw new UnauthorizedException();
    }
  }
}
const grants = {
  submit: ["agent"],
  read: ["agent", "reviewer"],
  decide: ["reviewer"],
  overview: ["reviewer"],
} as const;
type Permission = keyof typeof grants;
const permission = Symbol("permission");
export const Allow = (action: Permission) => SetMetadata(permission, action);
const demo = new Map([
  ["alice", "A"],
  ["ann", "A"],
  ["bob", "B"],
  ["ben", "B"],
]);
export type DeskRequest = {
  headers: Record<string, unknown>;
  profile: Profile;
};
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly tokens: AccessTokens | null,
    private readonly reflector: Reflector,
    private readonly store: Store,
  ) {}
  async canActivate(c: ExecutionContext) {
    const req = c.switchToHttp().getRequest<DeskRequest>();
    if (this.tokens)
      req.profile = await this.tokens.read(req.headers.authorization);
    else {
      const actor = req.headers["x-demo-user"];
      if (typeof actor !== "string" || !demo.has(actor))
        throw new UnauthorizedException();
      req.profile = { actor, tenant: demo.get(actor)! };
    }
    const action = this.reflector.get<Permission>(permission, c.getHandler());
    if (!action) throw new ForbiddenException();
    const p = req.profile;
    const rows = await within(this.store.db, p.tenant, (q) =>
      q(
        "SELECT 1 FROM members WHERE tenant=$1 AND actor=$2 AND enabled AND role=ANY($3::text[])",
        [p.tenant, p.actor, grants[action]],
      ),
    );
    if (rows.length !== 1) throw new ForbiddenException();
    return true;
  }
}
