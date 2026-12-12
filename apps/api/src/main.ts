import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Catch, HttpException, Module } from "@nestjs/common";
import type { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import fastifyCookie from "@fastify/cookie";
import type { FastifyReply, FastifyRequest } from "fastify";
import { checkSchema } from "@charweave/db";
import { Accounts } from "./accounts.js";
import { publicOrigin } from "./config.js";
import {
  AdminController,
  AuthController,
  HealthController,
  WorkController,
} from "./controllers.js";
import { ApiError } from "./http.js";
import { McpController } from "./mcp.js";
import { Mfa } from "./mfa.js";
import { Store } from "./store.js";
import { Work } from "./work.js";
import { ProjectFeatures } from "./project-features.js";
import { ProjectFeaturesController } from "./project-features-controller.js";
import { Notifications, NotificationsController } from "./notifications.js";

type Failure = { status: number; code: string; message: string };
function errorResponse(error: unknown, id: string): Failure {
  if (error instanceof ApiError)
    return {
      status: error.getStatus(),
      code: error.code,
      message: error.message,
    };
  const status =
    error instanceof HttpException
      ? error.getStatus()
      : Number((error as { statusCode?: unknown } | null)?.statusCode);
  if (status >= 400 && status < 500) {
    return {
      status,
      code: `HTTP_${status}`,
      message:
        status === 404
          ? "This resource is unavailable."
          : "The request could not be processed.",
    };
  }
  const dbCode = (error as { cause?: { code?: string } } | null)?.cause?.code;
  console.error(
    JSON.stringify({ event: "request.error", requestId: id, dbCode }),
  );
  if (
    dbCode === "57014" ||
    dbCode === "57P01" ||
    dbCode === "ECONNREFUSED" ||
    dbCode === "08006"
  ) {
    return {
      status: 503,
      code: "UNAVAILABLE",
      message: "The service is temporarily unavailable.",
    };
  }
  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message: "The request could not be completed.",
  };
}

function sendError(
  error: unknown,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const failure = errorResponse(error, request.id);
  return reply.status(failure.status).send({
    error: { code: failure.code, message: failure.message },
    requestId: request.id,
  });
}

@Catch()
class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    sendError(
      error,
      context.getRequest<FastifyRequest>(),
      context.getResponse<FastifyReply>(),
    );
  }
}

@Module({
  controllers: [
    AdminController,
    AuthController,
    HealthController,
    WorkController,
    ProjectFeaturesController,
    McpController,
    NotificationsController,
  ],
  providers: [Accounts, Mfa, Store, Work, ProjectFeatures, Notifications],
})
class AppModule {}

async function start() {
  publicOrigin();
  const adapter = new FastifyAdapter({
    bodyLimit: 64 * 1024,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
  });
  const instance = adapter.getInstance();
  instance.addHook("onRoute", (route) => {
    if (
      route.method === "POST" &&
      route.url === "/api/v1/issues/:id/attachments"
    )
      route.bodyLimit = 1536 * 1024;
  });
  instance.addHook("onRequest", async (request, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header("X-Request-Id", request.id);
  });
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    adapter,
    {
      logger: ["error", "warn"],
      abortOnError: false,
    },
  );
  await app.register(fastifyCookie);
  app.setGlobalPrefix("api/v1");
  app.useGlobalFilters(new Errors());
  app.enableShutdownHooks();
  await checkSchema(app.get(Store).db);
  await app.get(Mfa).validateKey();
  await app.listen(3000, "0.0.0.0");
  console.log("CharWeave API listening on port 3000.");
}

start().catch(() => {
  console.error(
    "CharWeave could not start. Check its configuration and database schema.",
  );
  process.exit(1);
});
