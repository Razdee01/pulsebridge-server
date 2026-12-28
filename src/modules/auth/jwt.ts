import jwt, { JwtPayload, SignOptions } from "jsonwebtoken";
import type { UserRole, UserStatus } from "../users/user.model";

export const JWT_NOT_CONFIGURED_MESSAGE =
  "JWT authentication is not configured. Add JWT_SECRET to the server .env.";

export interface JwtTokenPayload extends JwtPayload {
  sub: string;
  userId: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

export interface JwtClaimsInput {
  authUserId: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

export class JwtConfigurationError extends Error {
  constructor(message = JWT_NOT_CONFIGURED_MESSAGE) {
    super(message);
    this.name = "JwtConfigurationError";
  }
}

export function getJwtSecret(): string | null {
  const secret = process.env.JWT_SECRET?.trim();
  return secret ? secret : null;
}

function getJwtExpiresIn(): SignOptions["expiresIn"] {
  const configured = process.env.JWT_EXPIRES_IN?.trim();
  return (configured || "2h") as SignOptions["expiresIn"];
}

export function signJwtToken(input: JwtClaimsInput): string {
  const secret = getJwtSecret();
  if (!secret) {
    throw new JwtConfigurationError();
  }

  return jwt.sign(
    {
      sub: input.authUserId,
      userId: input.authUserId,
      email: input.email,
      role: input.role,
      status: input.status,
    },
    secret,
    { expiresIn: getJwtExpiresIn() },
  );
}

export function verifyJwtToken(token: string): JwtTokenPayload {
  const secret = getJwtSecret();
  if (!secret) {
    throw new JwtConfigurationError();
  }

  const decoded = jwt.verify(token, secret);
  const subject =
    typeof decoded === "string" ? undefined : (decoded.sub ?? decoded.userId);

  if (typeof subject !== "string" || !subject.trim()) {
    throw new jwt.JsonWebTokenError("Invalid token payload");
  }

  return decoded as JwtTokenPayload;
}
