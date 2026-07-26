#!/usr/bin/env npx tsx
/**
 * OpenTelemetry Demo Data Generator
 *
 * Simulates a complex e-commerce microservice architecture with ~30 services,
 * producing realistic traces, logs, and metrics with perfect context propagation.
 *
 * Usage:
 *   npx tsx scripts/generate-demo-data.ts [--url http://localhost:4318] [--rate 2] [--duration 0]
 *
 *   --url       OTLP HTTP endpoint (default: http://localhost:4318)
 *   --rate      Traces per second (default: 2)
 *   --duration  Seconds to run, 0 = forever (default: 0)
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
function flag(name: string, fallback: string): string {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1]! : fallback;
}

const BASE_URL = flag("url", "http://localhost:4318");
const RATE = Math.max(0.1, Number(flag("rate", "2")));
const DURATION = Number(flag("duration", "0"));

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const traceId = () => randomHex(16); // 32 hex chars
const spanId = () => randomHex(8); // 16 hex chars

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function weightedPick<T>(items: readonly T[], weights: readonly number[]): T {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return items[i]!;
  }
  return items[items.length - 1]!;
}

function randBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function toNano(ms: number): string {
  return (BigInt(Math.round(ms * 1_000_000))).toString();
}

function nowMs(): number {
  return Date.now();
}

// ---------------------------------------------------------------------------
// Service definitions
// ---------------------------------------------------------------------------

interface ServiceDef {
  name: string;
  version: string;
  language: string;
  namespace: string;
  host: string;
  port: number;
  k8sPod: string;
  k8sNode: string;
}

const NAMESPACES = ["production", "production", "production", "staging"] as const;
const K8S_NODES = [
  "ip-10-0-1-42.ec2.internal",
  "ip-10-0-1-87.ec2.internal",
  "ip-10-0-2-15.ec2.internal",
  "ip-10-0-2-63.ec2.internal",
  "ip-10-0-3-28.ec2.internal",
  "ip-10-0-3-91.ec2.internal",
];

const LANGUAGES: Record<string, { runtime: string; sdkName: string; sdkVersion: string }> = {
  go: { runtime: "go1.22.4", sdkName: "go.opentelemetry.io/otel", sdkVersion: "1.28.0" },
  python: { runtime: "CPython 3.12.3", sdkName: "opentelemetry-sdk", sdkVersion: "1.25.0" },
  node: { runtime: "Node.js 22.2.0", sdkName: "@opentelemetry/sdk-node", sdkVersion: "0.52.1" },
  java: { runtime: "OpenJDK 21.0.3", sdkName: "io.opentelemetry:opentelemetry-sdk", sdkVersion: "1.39.0" },
  rust: { runtime: "rustc 1.79.0", sdkName: "opentelemetry-rust", sdkVersion: "0.23.0" },
  dotnet: { runtime: ".NET 8.0.6", sdkName: "OpenTelemetry.Sdk", sdkVersion: "1.9.0" },
};

function makePodName(service: string): string {
  return `${service}-${randomHex(3)}-${randomHex(2)}`;
}

const SERVICE_DEFS: ServiceDef[] = [
  // Gateway & auth
  { name: "api-gateway", version: "3.14.2", language: "go", namespace: "production", host: "api-gateway-svc", port: 8080, k8sPod: "", k8sNode: "" },
  { name: "auth-service", version: "2.8.1", language: "java", namespace: "production", host: "auth-svc", port: 8081, k8sPod: "", k8sNode: "" },
  { name: "session-service", version: "1.5.0", language: "rust", namespace: "production", host: "session-svc", port: 6380, k8sPod: "", k8sNode: "" },
  { name: "rate-limiter", version: "1.2.0", language: "go", namespace: "production", host: "rate-limiter-svc", port: 8082, k8sPod: "", k8sNode: "" },
  // User domain
  { name: "user-service", version: "4.2.0", language: "java", namespace: "production", host: "user-svc", port: 8083, k8sPod: "", k8sNode: "" },
  { name: "profile-service", version: "2.1.3", language: "node", namespace: "production", host: "profile-svc", port: 3001, k8sPod: "", k8sNode: "" },
  // Catalog & search
  { name: "catalog-service", version: "5.0.1", language: "java", namespace: "production", host: "catalog-svc", port: 8084, k8sPod: "", k8sNode: "" },
  { name: "search-service", version: "3.7.2", language: "python", namespace: "production", host: "search-svc", port: 8085, k8sPod: "", k8sNode: "" },
  { name: "recommendation-service", version: "2.3.0", language: "python", namespace: "production", host: "recommendation-svc", port: 8086, k8sPod: "", k8sNode: "" },
  { name: "pricing-service", version: "3.1.4", language: "go", namespace: "production", host: "pricing-svc", port: 8087, k8sPod: "", k8sNode: "" },
  // Cart & order
  { name: "cart-service", version: "2.9.0", language: "node", namespace: "production", host: "cart-svc", port: 3002, k8sPod: "", k8sNode: "" },
  { name: "order-service", version: "6.1.2", language: "java", namespace: "production", host: "order-svc", port: 8088, k8sPod: "", k8sNode: "" },
  { name: "checkout-service", version: "3.4.1", language: "go", namespace: "production", host: "checkout-svc", port: 8089, k8sPod: "", k8sNode: "" },
  // Payment & billing
  { name: "payment-service", version: "4.5.0", language: "java", namespace: "production", host: "payment-svc", port: 8090, k8sPod: "", k8sNode: "" },
  { name: "billing-service", version: "2.2.1", language: "dotnet", namespace: "production", host: "billing-svc", port: 8091, k8sPod: "", k8sNode: "" },
  { name: "tax-service", version: "1.8.0", language: "go", namespace: "production", host: "tax-svc", port: 8092, k8sPod: "", k8sNode: "" },
  // Fraud
  { name: "fraud-detection-service", version: "3.0.2", language: "python", namespace: "production", host: "fraud-svc", port: 8093, k8sPod: "", k8sNode: "" },
  // Inventory & warehouse
  { name: "inventory-service", version: "4.0.3", language: "java", namespace: "production", host: "inventory-svc", port: 8094, k8sPod: "", k8sNode: "" },
  { name: "warehouse-service", version: "2.6.1", language: "go", namespace: "production", host: "warehouse-svc", port: 8095, k8sPod: "", k8sNode: "" },
  // Shipping & fulfillment
  { name: "shipping-service", version: "3.3.0", language: "dotnet", namespace: "production", host: "shipping-svc", port: 8096, k8sPod: "", k8sNode: "" },
  { name: "fulfillment-service", version: "2.1.0", language: "go", namespace: "production", host: "fulfillment-svc", port: 8097, k8sPod: "", k8sNode: "" },
  // Notifications
  { name: "notification-service", version: "3.5.2", language: "node", namespace: "production", host: "notification-svc", port: 3003, k8sPod: "", k8sNode: "" },
  { name: "email-service", version: "2.4.1", language: "python", namespace: "production", host: "email-svc", port: 8098, k8sPod: "", k8sNode: "" },
  { name: "sms-service", version: "1.9.0", language: "node", namespace: "production", host: "sms-svc", port: 3004, k8sPod: "", k8sNode: "" },
  { name: "push-notification-service", version: "1.3.2", language: "go", namespace: "production", host: "push-svc", port: 8099, k8sPod: "", k8sNode: "" },
  // Storage & media
  { name: "file-storage-service", version: "2.0.0", language: "rust", namespace: "production", host: "file-storage-svc", port: 8100, k8sPod: "", k8sNode: "" },
  { name: "image-processor", version: "1.7.0", language: "python", namespace: "production", host: "image-processor-svc", port: 8101, k8sPod: "", k8sNode: "" },
  // Reviews & loyalty
  { name: "review-service", version: "2.5.0", language: "node", namespace: "production", host: "review-svc", port: 3005, k8sPod: "", k8sNode: "" },
  { name: "loyalty-service", version: "1.6.0", language: "dotnet", namespace: "production", host: "loyalty-svc", port: 8102, k8sPod: "", k8sNode: "" },
  // Infra services
  { name: "cache-service", version: "1.1.0", language: "go", namespace: "production", host: "cache-svc", port: 6379, k8sPod: "", k8sNode: "" },
  { name: "audit-service", version: "2.3.0", language: "java", namespace: "production", host: "audit-svc", port: 8103, k8sPod: "", k8sNode: "" },
  { name: "analytics-service", version: "3.2.1", language: "python", namespace: "production", host: "analytics-svc", port: 8104, k8sPod: "", k8sNode: "" },
  { name: "config-service", version: "1.4.0", language: "go", namespace: "production", host: "config-svc", port: 8105, k8sPod: "", k8sNode: "" },
  { name: "feature-flag-service", version: "1.2.0", language: "go", namespace: "production", host: "feature-flag-svc", port: 8106, k8sPod: "", k8sNode: "" },
];

// Assign stable pod names and nodes
for (const svc of SERVICE_DEFS) {
  svc.k8sPod = makePodName(svc.name);
  svc.k8sNode = pick(K8S_NODES);
}

const svc = (name: string): ServiceDef => SERVICE_DEFS.find((s) => s.name === name)!;

function makeResource(s: ServiceDef) {
  const lang = LANGUAGES[s.language]!;
  return {
    attributes: [
      kv("service.name", s.name),
      kv("service.version", s.version),
      kv("service.namespace", s.namespace),
      kv("deployment.environment", s.namespace),
      kv("telemetry.sdk.name", lang.sdkName),
      kv("telemetry.sdk.version", lang.sdkVersion),
      kv("telemetry.sdk.language", s.language),
      kv("process.runtime.name", lang.runtime.split(" ")[0]!),
      kv("process.runtime.version", lang.runtime.split(" ")[1] ?? lang.runtime),
      kv("host.name", s.k8sPod),
      kv("k8s.pod.name", s.k8sPod),
      kv("k8s.node.name", s.k8sNode),
      kv("k8s.namespace.name", s.namespace),
      kv("cloud.provider", "aws"),
      kv("cloud.region", "us-east-1"),
      kv("cloud.availability_zone", pick(["us-east-1a", "us-east-1b", "us-east-1c"])),
    ],
  };
}

function makeScope(s: ServiceDef) {
  const lang = LANGUAGES[s.language]!;
  return { name: lang.sdkName, version: lang.sdkVersion };
}

// ---------------------------------------------------------------------------
// OTLP JSON helpers
// ---------------------------------------------------------------------------

function kv(key: string, value: string | number | boolean) {
  if (typeof value === "string") return { key, value: { stringValue: value } };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { key, value: { intValue: value } }
      : { key, value: { doubleValue: value } };
  }
  return { key, value: { boolValue: value } };
}

// ---------------------------------------------------------------------------
// User context
// ---------------------------------------------------------------------------

const USER_IDS = [
  "usr_7f3a2b1c", "usr_9e4d8f6a", "usr_1b5c3d7e", "usr_4a8e2f9b",
  "usr_6c1d5a3f", "usr_8b7e4c2d", "usr_2d9f1a5e", "usr_5e3b7c8f",
  "usr_a1c4d6e9", "usr_3f8b2e7a", "usr_c5d1a9f4", "usr_e7b3f2c6",
  "usr_0d4a8e1b", "usr_f6c9d3a5", "usr_b2e7f4c8",
];

const SESSION_IDS = USER_IDS.map((u) => `sess_${u.slice(4)}_${randomHex(4)}`);

const USER_AGENTS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
  "ShopMobileApp/4.2.0 (Android 14; Pixel 8 Pro)",
  "ShopMobileApp/4.2.0 (iOS 17.5; iPhone15,3)",
];

const REQUEST_IDS: string[] = [];

interface UserCtx {
  userId: string;
  sessionId: string;
  userAgent: string;
  clientIp: string;
  requestId: string;
}

function randomUserCtx(): UserCtx {
  const idx = Math.floor(Math.random() * USER_IDS.length);
  const requestId = `req_${randomHex(8)}`;
  REQUEST_IDS.push(requestId);
  return {
    userId: USER_IDS[idx]!,
    sessionId: SESSION_IDS[idx]!,
    userAgent: pick(USER_AGENTS),
    clientIp: `${pick([172, 192])}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`,
    requestId,
  };
}

function userAttributes(ctx: UserCtx) {
  return [
    kv("user.id", ctx.userId),
    kv("session.id", ctx.sessionId),
    kv("http.user_agent", ctx.userAgent),
    kv("net.peer.ip", ctx.clientIp),
    kv("request.id", ctx.requestId),
  ];
}

// ---------------------------------------------------------------------------
// Span builder
// ---------------------------------------------------------------------------

interface SpanBuilder {
  traceId: string;
  spanId: string;
  parentSpanId: string;
  name: string;
  kind: number;
  startMs: number;
  endMs: number;
  status: { code: number; message?: string };
  attributes: ReturnType<typeof kv>[];
  events: any[];
  service: ServiceDef;
}

const allSpans: SpanBuilder[] = [];
const allLogs: any[] = [];

function buildSpan(opts: {
  tId: string;
  parentId: string;
  service: ServiceDef;
  name: string;
  kind: number; // 0=INTERNAL,1=SERVER,2=CLIENT,3=PRODUCER,4=CONSUMER
  startMs: number;
  durationMs: number;
  status?: { code: number; message?: string };
  attributes?: ReturnType<typeof kv>[];
  events?: any[];
  userCtx: UserCtx;
}): SpanBuilder {
  const sid = spanId();
  const s: SpanBuilder = {
    traceId: opts.tId,
    spanId: sid,
    parentSpanId: opts.parentId,
    name: opts.name,
    kind: opts.kind,
    startMs: opts.startMs,
    endMs: opts.startMs + opts.durationMs,
    status: opts.status ?? { code: 0 },
    attributes: [
      ...userAttributes(opts.userCtx),
      ...(opts.attributes ?? []),
    ],
    events: opts.events ?? [],
    service: opts.service,
  };
  allSpans.push(s);
  return s;
}

// ---------------------------------------------------------------------------
// Log builder
// ---------------------------------------------------------------------------

type Severity = "TRACE" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";
const SEV_NUM: Record<Severity, number> = { TRACE: 1, DEBUG: 5, INFO: 9, WARN: 13, ERROR: 17, FATAL: 21 };

function buildLog(opts: {
  tId: string;
  sId: string;
  service: ServiceDef;
  severity: Severity;
  body: string;
  timeMs: number;
  attributes?: ReturnType<typeof kv>[];
  userCtx: UserCtx;
}) {
  allLogs.push({
    timeUnixNano: toNano(opts.timeMs),
    observedTimeUnixNano: toNano(opts.timeMs + randBetween(0, 2)),
    severityNumber: SEV_NUM[opts.severity],
    severityText: opts.severity,
    body: { stringValue: opts.body },
    attributes: [
      ...userAttributes(opts.userCtx),
      ...(opts.attributes ?? []),
    ],
    traceId: opts.tId,
    spanId: opts.sId,
    resource: makeResource(opts.service),
    scope: makeScope(opts.service),
    service: opts.service,
  });
}

// Helper to emit typical logs for a span
function emitSpanLogs(span: SpanBuilder, ctx: UserCtx, extraLogs?: { severity: Severity; body: string; timeOffsetMs?: number }[]) {
  // Entry log
  buildLog({
    tId: span.traceId,
    sId: span.spanId,
    service: span.service,
    severity: "DEBUG",
    body: `Starting ${span.name}`,
    timeMs: span.startMs + 0.1,
    userCtx: ctx,
  });

  // Extra logs
  if (extraLogs) {
    for (const l of extraLogs) {
      buildLog({
        tId: span.traceId,
        sId: span.spanId,
        service: span.service,
        severity: l.severity,
        body: l.body,
        timeMs: span.startMs + (l.timeOffsetMs ?? randBetween(1, span.endMs - span.startMs)),
        userCtx: ctx,
      });
    }
  }

  // Completion log
  const dur = span.endMs - span.startMs;
  if (span.status.code === 2) {
    buildLog({
      tId: span.traceId,
      sId: span.spanId,
      service: span.service,
      severity: "ERROR",
      body: `${span.name} failed: ${span.status.message ?? "unknown error"} (${dur.toFixed(1)}ms)`,
      timeMs: span.endMs - 0.1,
      userCtx: ctx,
    });
  } else {
    buildLog({
      tId: span.traceId,
      sId: span.spanId,
      service: span.service,
      severity: "INFO",
      body: `Completed ${span.name} in ${dur.toFixed(1)}ms`,
      timeMs: span.endMs - 0.1,
      userCtx: ctx,
    });
  }
}

// ---------------------------------------------------------------------------
// Trace scenarios
// ---------------------------------------------------------------------------

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const DB_SYSTEMS = ["postgresql", "mysql", "redis", "mongodb", "elasticsearch"] as const;
const PRODUCT_IDS = ["prod_a1b2c3", "prod_d4e5f6", "prod_g7h8i9", "prod_j0k1l2", "prod_m3n4o5", "prod_p6q7r8", "prod_s9t0u1"];
const ORDER_IDS = () => `ord_${randomHex(6)}`;

function httpAttrs(method: string, route: string, statusCode: number, host: string, port: number) {
  return [
    kv("http.method", method),
    kv("http.route", route),
    kv("http.status_code", statusCode),
    kv("http.target", route),
    kv("http.scheme", "https"),
    kv("net.host.name", host),
    kv("net.host.port", port),
    kv("http.response_content_length", Math.floor(randBetween(200, 50000))),
  ];
}

function dbAttrs(system: string, statement: string, table: string) {
  return [
    kv("db.system", system),
    kv("db.statement", statement),
    kv("db.sql.table", table),
    kv("db.operation", statement.split(" ")[0]!.toUpperCase()),
    kv("db.name", "shop_db"),
    kv("net.peer.name", `${system}-primary.internal`),
    kv("net.peer.port", system === "postgresql" ? 5432 : system === "mysql" ? 3306 : system === "redis" ? 6379 : system === "mongodb" ? 27017 : 9200),
  ];
}

function rpcAttrs(system: string, service: string, method: string) {
  return [
    kv("rpc.system", system),
    kv("rpc.service", service),
    kv("rpc.method", method),
  ];
}

function messagingAttrs(system: string, destination: string, operation: string) {
  return [
    kv("messaging.system", system),
    kv("messaging.destination", destination),
    kv("messaging.operation", operation),
    kv("messaging.message_id", `msg_${randomHex(8)}`),
  ];
}

// ------ Scenario 1: User Login ------
function scenarioUserLogin() {
  const ctx = randomUserCtx();
  const tId = traceId();
  const now = nowMs();
  let t = now;

  // api-gateway
  const gateway = buildSpan({ tId, parentId: "", service: svc("api-gateway"), name: "POST /api/v2/auth/login", kind: 1, startMs: t, durationMs: randBetween(85, 180), userCtx: ctx, attributes: [...httpAttrs("POST", "/api/v2/auth/login", 200, "api.shopexample.com", 443), kv("http.flavor", "2.0")] });
  emitSpanLogs(gateway, ctx);

  // rate-limiter check
  t += 1;
  const rl = buildSpan({ tId, parentId: gateway.spanId, service: svc("rate-limiter"), name: "RateLimit.Check", kind: 1, startMs: t, durationMs: randBetween(1, 4), userCtx: ctx, attributes: [...rpcAttrs("grpc", "RateLimit", "Check"), kv("rate_limit.bucket", "auth_login"), kv("rate_limit.remaining", Math.floor(randBetween(50, 200)))] });
  emitSpanLogs(rl, ctx);

  // auth-service
  t += 3;
  const auth = buildSpan({ tId, parentId: gateway.spanId, service: svc("auth-service"), name: "POST /internal/auth/login", kind: 1, startMs: t, durationMs: randBetween(50, 120), userCtx: ctx, attributes: httpAttrs("POST", "/internal/auth/login", 200, "auth-svc", 8081) });
  emitSpanLogs(auth, ctx, [{ severity: "INFO", body: `Authenticating user ${ctx.userId} via password grant` }]);

  // auth → DB lookup
  t += 2;
  const authDb = buildSpan({ tId, parentId: auth.spanId, service: svc("auth-service"), name: "SELECT users", kind: 2, startMs: t, durationMs: randBetween(3, 15), userCtx: ctx, attributes: dbAttrs("postgresql", `SELECT id, email, password_hash, totp_secret FROM users WHERE id = '${ctx.userId}'`, "users") });
  emitSpanLogs(authDb, ctx);

  // auth → bcrypt verify (internal)
  t += 18;
  const bcrypt = buildSpan({ tId, parentId: auth.spanId, service: svc("auth-service"), name: "bcrypt.verify", kind: 0, startMs: t, durationMs: randBetween(15, 35), userCtx: ctx, attributes: [kv("auth.method", "password"), kv("auth.mfa_enabled", Math.random() > 0.5)] });

  // auth → session-service
  t += 40;
  const sess = buildSpan({ tId, parentId: auth.spanId, service: svc("session-service"), name: "Session.Create", kind: 1, startMs: t, durationMs: randBetween(4, 12), userCtx: ctx, attributes: [...rpcAttrs("grpc", "SessionService", "Create"), kv("session.ttl_seconds", 86400)] });
  emitSpanLogs(sess, ctx, [{ severity: "INFO", body: `Created session ${ctx.sessionId} for user ${ctx.userId}, TTL=86400s` }]);

  // session → redis
  const sessRedis = buildSpan({ tId, parentId: sess.spanId, service: svc("session-service"), name: "SET session", kind: 2, startMs: t + 1, durationMs: randBetween(1, 3), userCtx: ctx, attributes: dbAttrs("redis", `SET session:${ctx.sessionId} ... EX 86400`, "sessions") });

  // auth → user-service (fetch profile)
  t += 15;
  const userFetch = buildSpan({ tId, parentId: auth.spanId, service: svc("user-service"), name: "GET /internal/users/{userId}", kind: 1, startMs: t, durationMs: randBetween(8, 25), userCtx: ctx, attributes: httpAttrs("GET", `/internal/users/${ctx.userId}`, 200, "user-svc", 8083) });
  emitSpanLogs(userFetch, ctx);

  const userDb = buildSpan({ tId, parentId: userFetch.spanId, service: svc("user-service"), name: "SELECT user_profiles", kind: 2, startMs: t + 1, durationMs: randBetween(2, 8), userCtx: ctx, attributes: dbAttrs("postgresql", `SELECT * FROM user_profiles WHERE user_id = '${ctx.userId}'`, "user_profiles") });

  // audit log
  t = gateway.endMs - 8;
  const audit = buildSpan({ tId, parentId: gateway.spanId, service: svc("audit-service"), name: "AuditLog.Write", kind: 1, startMs: t, durationMs: randBetween(3, 8), userCtx: ctx, attributes: [...rpcAttrs("grpc", "AuditService", "Write"), kv("audit.action", "user.login"), kv("audit.outcome", "success")] });
  emitSpanLogs(audit, ctx, [{ severity: "INFO", body: `Audit: user.login success for ${ctx.userId} from ${ctx.clientIp}` }]);
}

// ------ Scenario 2: Product Search ------
function scenarioProductSearch() {
  const ctx = randomUserCtx();
  const tId = traceId();
  const now = nowMs();
  let t = now;
  const query = pick(["wireless headphones", "running shoes", "laptop stand", "mechanical keyboard", "usb-c hub", "yoga mat", "coffee maker"]);

  const gateway = buildSpan({ tId, parentId: "", service: svc("api-gateway"), name: "GET /api/v2/search", kind: 1, startMs: t, durationMs: randBetween(60, 200), userCtx: ctx, attributes: [...httpAttrs("GET", "/api/v2/search", 200, "api.shopexample.com", 443), kv("search.query", query), kv("search.page", 1), kv("search.per_page", 24)] });
  emitSpanLogs(gateway, ctx);

  // feature flag check
  t += 1;
  const ff = buildSpan({ tId, parentId: gateway.spanId, service: svc("feature-flag-service"), name: "FeatureFlag.Evaluate", kind: 1, startMs: t, durationMs: randBetween(1, 3), userCtx: ctx, attributes: [...rpcAttrs("grpc", "FeatureFlagService", "Evaluate"), kv("feature_flag.key", "search_v2_enabled"), kv("feature_flag.value", true)] });

  // cache check
  t += 2;
  const cacheCheck = buildSpan({ tId, parentId: gateway.spanId, service: svc("cache-service"), name: "GET cache", kind: 2, startMs: t, durationMs: randBetween(1, 3), userCtx: ctx, attributes: [...dbAttrs("redis", `GET search:${query.replace(/ /g, "_")}:page1`, "search_cache"), kv("cache.hit", false)] });
  emitSpanLogs(cacheCheck, ctx, [{ severity: "DEBUG", body: `Cache MISS for search query: "${query}"` }]);

  // search-service
  t += 4;
  const search = buildSpan({ tId, parentId: gateway.spanId, service: svc("search-service"), name: "POST /internal/search", kind: 1, startMs: t, durationMs: randBetween(30, 80), userCtx: ctx, attributes: [...httpAttrs("POST", "/internal/search", 200, "search-svc", 8085), kv("search.query", query), kv("search.results_count", Math.floor(randBetween(12, 200)))] });
  emitSpanLogs(search, ctx, [{ severity: "INFO", body: `Searching index for: "${query}"` }]);

  // search → elasticsearch
  const esQuery = buildSpan({ tId, parentId: search.spanId, service: svc("search-service"), name: "elasticsearch.search", kind: 2, startMs: t + 2, durationMs: randBetween(10, 40), userCtx: ctx, attributes: [...dbAttrs("elasticsearch", `{"query":{"multi_match":{"query":"${query}","fields":["name^3","description","tags"]}}}`, "products"), kv("elasticsearch.index", "products_v3")] });
  emitSpanLogs(esQuery, ctx);

  // search → recommendation-service
  t += 35;
  const rec = buildSpan({ tId, parentId: search.spanId, service: svc("recommendation-service"), name: "Recommend.Personalize", kind: 1, startMs: t, durationMs: randBetween(15, 45), userCtx: ctx, attributes: [...rpcAttrs("grpc", "RecommendationService", "Personalize"), kv("recommendation.model", "collaborative_filtering_v3"), kv("recommendation.count", 6)] });
  emitSpanLogs(rec, ctx, [{ severity: "INFO", body: `Generating personalized recommendations for ${ctx.userId}, model=collaborative_filtering_v3` }]);

  // recommendation → ML model inference (internal)
  const mlInference = buildSpan({ tId, parentId: rec.spanId, service: svc("recommendation-service"), name: "ml.inference", kind: 0, startMs: t + 2, durationMs: randBetween(8, 25), userCtx: ctx, attributes: [kv("ml.model.name", "cf_v3_20240601"), kv("ml.model.version", "3.2.1"), kv("ml.inference.batch_size", 1)] });

  // pricing enrichment
  t += 50;
  const pricing = buildSpan({ tId, parentId: gateway.spanId, service: svc("pricing-service"), name: "Pricing.BatchGet", kind: 1, startMs: t, durationMs: randBetween(8, 20), userCtx: ctx, attributes: [...rpcAttrs("grpc", "PricingService", "BatchGet"), kv("pricing.product_count", 24), kv("pricing.currency", "USD")] });
  emitSpanLogs(pricing, ctx);

  // pricing → redis cache
  const priceCache = buildSpan({ tId, parentId: pricing.spanId, service: svc("pricing-service"), name: "GET pricing cache", kind: 2, startMs: t + 1, durationMs: randBetween(1, 3), userCtx: ctx, attributes: [...dbAttrs("redis", "MGET pricing:prod_*", "pricing_cache"), kv("cache.hit", true), kv("cache.keys_requested", 24), kv("cache.keys_found", Math.floor(randBetween(20, 24)))] });

  // cache write
  t = gateway.endMs - 5;
  const cacheWrite = buildSpan({ tId, parentId: gateway.spanId, service: svc("cache-service"), name: "SET cache", kind: 2, startMs: t, durationMs: randBetween(1, 4), userCtx: ctx, attributes: [...dbAttrs("redis", `SET search:${query.replace(/ /g, "_")}:page1 ... EX 300`, "search_cache"), kv("cache.ttl_seconds", 300)] });
}

// ------ Scenario 3: Place Order (complex, many services) ------
function scenarioPlaceOrder() {
  const ctx = randomUserCtx();
  const tId = traceId();
  const now = nowMs();
  let t = now;
  const orderId = ORDER_IDS();
  const productIds = [pick(PRODUCT_IDS), pick(PRODUCT_IDS)];
  const totalAmount = Math.floor(randBetween(29_99, 599_99)) / 100;
  const shouldError = Math.random() < 0.08; // 8% error rate

  // api-gateway
  const gateway = buildSpan({ tId, parentId: "", service: svc("api-gateway"), name: "POST /api/v2/orders", kind: 1, startMs: t, durationMs: randBetween(300, 800), userCtx: ctx, attributes: [...httpAttrs("POST", "/api/v2/orders", shouldError ? 500 : 201, "api.shopexample.com", 443), kv("order.id", orderId)] });
  emitSpanLogs(gateway, ctx);

  // rate limit
  t += 1;
  buildSpan({ tId, parentId: gateway.spanId, service: svc("rate-limiter"), name: "RateLimit.Check", kind: 1, startMs: t, durationMs: randBetween(1, 3), userCtx: ctx, attributes: [...rpcAttrs("grpc", "RateLimit", "Check"), kv("rate_limit.bucket", "orders_create")] });

  // checkout-service
  t += 3;
  const checkout = buildSpan({ tId, parentId: gateway.spanId, service: svc("checkout-service"), name: "Checkout.Process", kind: 1, startMs: t, durationMs: randBetween(250, 700), userCtx: ctx, attributes: [...rpcAttrs("grpc", "CheckoutService", "Process"), kv("order.id", orderId), kv("order.total_amount", totalAmount), kv("order.currency", "USD"), kv("order.item_count", productIds.length)], status: shouldError ? { code: 2, message: "payment processing failed" } : { code: 1 } });
  emitSpanLogs(checkout, ctx, [{ severity: "INFO", body: `Processing checkout for order ${orderId}, total=$${totalAmount}` }]);

  // cart validation
  t += 2;
  const cartValidate = buildSpan({ tId, parentId: checkout.spanId, service: svc("cart-service"), name: "GET /internal/carts/{userId}", kind: 1, startMs: t, durationMs: randBetween(8, 20), userCtx: ctx, attributes: httpAttrs("GET", `/internal/carts/${ctx.userId}`, 200, "cart-svc", 3002) });
  emitSpanLogs(cartValidate, ctx);

  const cartDb = buildSpan({ tId, parentId: cartValidate.spanId, service: svc("cart-service"), name: "SELECT carts", kind: 2, startMs: t + 1, durationMs: randBetween(2, 6), userCtx: ctx, attributes: dbAttrs("postgresql", `SELECT * FROM cart_items WHERE user_id = '${ctx.userId}' AND status = 'active'`, "cart_items") });

  // fraud detection
  t += 20;
  const fraudDur = randBetween(30, 80);
  const fraud = buildSpan({ tId, parentId: checkout.spanId, service: svc("fraud-detection-service"), name: "FraudCheck.Evaluate", kind: 1, startMs: t, durationMs: fraudDur, userCtx: ctx, attributes: [...rpcAttrs("grpc", "FraudCheckService", "Evaluate"), kv("fraud.risk_score", Math.floor(randBetween(1, 35))), kv("fraud.model_version", "v4.1.2"), kv("fraud.decision", "approve")] });
  emitSpanLogs(fraud, ctx, [
    { severity: "INFO", body: `Fraud check for ${ctx.userId}: risk_score=12, decision=approve` },
    { severity: "DEBUG", body: `Fraud model v4.1.2 features: ip_country=US, amount=${totalAmount}, user_age_days=342` },
  ]);

  // fraud → ML model
  buildSpan({ tId, parentId: fraud.spanId, service: svc("fraud-detection-service"), name: "ml.inference", kind: 0, startMs: t + 3, durationMs: randBetween(10, 30), userCtx: ctx, attributes: [kv("ml.model.name", "fraud_xgboost_v4"), kv("ml.model.version", "4.1.2"), kv("ml.inference.latency_ms", Math.floor(randBetween(10, 30)))] });

  // inventory reservation
  t += fraudDur + 5;
  const inv = buildSpan({ tId, parentId: checkout.spanId, service: svc("inventory-service"), name: "Inventory.Reserve", kind: 1, startMs: t, durationMs: randBetween(15, 40), userCtx: ctx, attributes: [...rpcAttrs("grpc", "InventoryService", "Reserve"), kv("inventory.product_ids", productIds.join(",")), kv("inventory.warehouse", "us-east-1-wh01")] });
  emitSpanLogs(inv, ctx, [{ severity: "INFO", body: `Reserved inventory for ${productIds.length} items in warehouse us-east-1-wh01` }]);

  const invDb = buildSpan({ tId, parentId: inv.spanId, service: svc("inventory-service"), name: "UPDATE inventory", kind: 2, startMs: t + 2, durationMs: randBetween(3, 10), userCtx: ctx, attributes: dbAttrs("postgresql", `UPDATE inventory SET reserved = reserved + 1 WHERE product_id IN ('${productIds.join("','")}') AND available > 0`, "inventory") });

  // tax calculation
  t += 45;
  const tax = buildSpan({ tId, parentId: checkout.spanId, service: svc("tax-service"), name: "Tax.Calculate", kind: 1, startMs: t, durationMs: randBetween(10, 25), userCtx: ctx, attributes: [...rpcAttrs("grpc", "TaxService", "Calculate"), kv("tax.jurisdiction", "US-NY"), kv("tax.rate", 0.08875), kv("tax.amount", Math.floor(totalAmount * 0.08875 * 100) / 100)] });
  emitSpanLogs(tax, ctx);

  // payment
  t += 30;
  const paymentDur = randBetween(50, 180);
  const paymentStatus = shouldError ? { code: 2, message: "Payment declined: insufficient funds" } : { code: 1 };
  const payment = buildSpan({ tId, parentId: checkout.spanId, service: svc("payment-service"), name: "Payment.Charge", kind: 1, startMs: t, durationMs: paymentDur, userCtx: ctx, attributes: [...rpcAttrs("grpc", "PaymentService", "Charge"), kv("payment.method", pick(["credit_card", "debit_card", "apple_pay", "google_pay"])), kv("payment.amount", totalAmount), kv("payment.currency", "USD"), kv("payment.provider", "stripe"), kv("payment.transaction_id", `txn_${randomHex(8)}`)], status: paymentStatus });
  emitSpanLogs(payment, ctx, shouldError
    ? [{ severity: "ERROR", body: `Payment declined for order ${orderId}: insufficient funds. Amount=$${totalAmount}` }]
    : [{ severity: "INFO", body: `Payment authorized for order ${orderId}, amount=$${totalAmount}, provider=stripe` }]);

  // payment → stripe API call
  const stripeCall = buildSpan({ tId, parentId: payment.spanId, service: svc("payment-service"), name: "HTTP POST api.stripe.com/v1/charges", kind: 2, startMs: t + 5, durationMs: randBetween(30, 120), userCtx: ctx, attributes: [kv("http.method", "POST"), kv("http.url", "https://api.stripe.com/v1/charges"), kv("http.status_code", shouldError ? 402 : 200), kv("net.peer.name", "api.stripe.com"), kv("net.peer.port", 443)], status: paymentStatus });

  if (shouldError) {
    // Short-circuit on payment error
    gateway.status = { code: 2, message: "payment processing failed" };
    return;
  }

  // billing
  t += paymentDur + 5;
  const billing = buildSpan({ tId, parentId: checkout.spanId, service: svc("billing-service"), name: "Billing.CreateInvoice", kind: 1, startMs: t, durationMs: randBetween(10, 25), userCtx: ctx, attributes: [...rpcAttrs("grpc", "BillingService", "CreateInvoice"), kv("billing.invoice_id", `inv_${randomHex(6)}`), kv("billing.amount", totalAmount)] });
  emitSpanLogs(billing, ctx);

  // order creation
  t += 30;
  const order = buildSpan({ tId, parentId: checkout.spanId, service: svc("order-service"), name: "Order.Create", kind: 1, startMs: t, durationMs: randBetween(15, 35), userCtx: ctx, attributes: [...rpcAttrs("grpc", "OrderService", "Create"), kv("order.id", orderId), kv("order.status", "confirmed")] });
  emitSpanLogs(order, ctx, [{ severity: "INFO", body: `Order ${orderId} created successfully, status=confirmed` }]);

  const orderDb = buildSpan({ tId, parentId: order.spanId, service: svc("order-service"), name: "INSERT orders", kind: 2, startMs: t + 1, durationMs: randBetween(3, 10), userCtx: ctx, attributes: dbAttrs("postgresql", `INSERT INTO orders (id, user_id, total, status) VALUES ('${orderId}', '${ctx.userId}', ${totalAmount}, 'confirmed')`, "orders") });

  // fulfillment
  t += 40;
  const fulfill = buildSpan({ tId, parentId: checkout.spanId, service: svc("fulfillment-service"), name: "Fulfillment.Initiate", kind: 1, startMs: t, durationMs: randBetween(20, 50), userCtx: ctx, attributes: [...rpcAttrs("grpc", "FulfillmentService", "Initiate"), kv("fulfillment.order_id", orderId), kv("fulfillment.warehouse", "us-east-1-wh01")] });
  emitSpanLogs(fulfill, ctx, [{ severity: "INFO", body: `Fulfillment initiated for order ${orderId} at warehouse us-east-1-wh01` }]);

  // fulfillment → warehouse
  const warehouse = buildSpan({ tId, parentId: fulfill.spanId, service: svc("warehouse-service"), name: "Warehouse.PickAndPack", kind: 1, startMs: t + 3, durationMs: randBetween(8, 20), userCtx: ctx, attributes: [...rpcAttrs("grpc", "WarehouseService", "PickAndPack"), kv("warehouse.id", "us-east-1-wh01"), kv("warehouse.zone", "A3")] });
  emitSpanLogs(warehouse, ctx);

  // fulfillment → shipping
  const shipping = buildSpan({ tId, parentId: fulfill.spanId, service: svc("shipping-service"), name: "Shipping.CreateLabel", kind: 1, startMs: t + 15, durationMs: randBetween(10, 25), userCtx: ctx, attributes: [...rpcAttrs("grpc", "ShippingService", "CreateLabel"), kv("shipping.carrier", pick(["ups", "fedex", "usps"])), kv("shipping.tracking_number", `1Z${randomHex(8).toUpperCase()}`), kv("shipping.method", pick(["ground", "express", "next_day"]))] });
  emitSpanLogs(shipping, ctx);

  // async: notifications (published as message)
  t += 55;
  const notifPub = buildSpan({ tId, parentId: checkout.spanId, service: svc("checkout-service"), name: "kafka.publish order.confirmed", kind: 3, startMs: t, durationMs: randBetween(2, 8), userCtx: ctx, attributes: messagingAttrs("kafka", "order.confirmed", "publish") });

  // notification consumer
  t += randBetween(5, 30);
  const notifConsume = buildSpan({ tId, parentId: notifPub.spanId, service: svc("notification-service"), name: "kafka.consume order.confirmed", kind: 4, startMs: t, durationMs: randBetween(20, 60), userCtx: ctx, attributes: messagingAttrs("kafka", "order.confirmed", "receive") });
  emitSpanLogs(notifConsume, ctx, [{ severity: "INFO", body: `Processing order confirmation notification for ${ctx.userId}` }]);

  // notification → email
  const email = buildSpan({ tId, parentId: notifConsume.spanId, service: svc("email-service"), name: "Email.Send", kind: 1, startMs: t + 3, durationMs: randBetween(15, 40), userCtx: ctx, attributes: [...rpcAttrs("grpc", "EmailService", "Send"), kv("email.template", "order_confirmation"), kv("email.recipient", `${ctx.userId}@example.com`)] });
  emitSpanLogs(email, ctx, [{ severity: "INFO", body: `Sent order_confirmation email to ${ctx.userId}@example.com` }]);

  // notification → push
  const push = buildSpan({ tId, parentId: notifConsume.spanId, service: svc("push-notification-service"), name: "Push.Send", kind: 1, startMs: t + 5, durationMs: randBetween(10, 30), userCtx: ctx, attributes: [...rpcAttrs("grpc", "PushService", "Send"), kv("push.platform", pick(["ios", "android"])), kv("push.title", "Order Confirmed!")] });
  emitSpanLogs(push, ctx);

  // loyalty points
  t += 65;
  const loyalty = buildSpan({ tId, parentId: checkout.spanId, service: svc("loyalty-service"), name: "Loyalty.AwardPoints", kind: 1, startMs: t, durationMs: randBetween(8, 20), userCtx: ctx, attributes: [...rpcAttrs("grpc", "LoyaltyService", "AwardPoints"), kv("loyalty.points_awarded", Math.floor(totalAmount * 10)), kv("loyalty.tier", pick(["bronze", "silver", "gold", "platinum"]))] });
  emitSpanLogs(loyalty, ctx, [{ severity: "INFO", body: `Awarded ${Math.floor(totalAmount * 10)} loyalty points to ${ctx.userId}` }]);

  // analytics event
  t += 75;
  const analyticsPub = buildSpan({ tId, parentId: checkout.spanId, service: svc("checkout-service"), name: "kafka.publish analytics.order", kind: 3, startMs: t, durationMs: randBetween(1, 5), userCtx: ctx, attributes: messagingAttrs("kafka", "analytics.events", "publish") });
  const analyticsConsume = buildSpan({ tId, parentId: analyticsPub.spanId, service: svc("analytics-service"), name: "kafka.consume analytics.order", kind: 4, startMs: t + randBetween(3, 15), durationMs: randBetween(5, 15), userCtx: ctx, attributes: [...messagingAttrs("kafka", "analytics.events", "receive"), kv("analytics.event_type", "order_placed")] });

  // audit
  t = gateway.endMs - 10;
  const audit = buildSpan({ tId, parentId: gateway.spanId, service: svc("audit-service"), name: "AuditLog.Write", kind: 1, startMs: t, durationMs: randBetween(3, 8), userCtx: ctx, attributes: [...rpcAttrs("grpc", "AuditService", "Write"), kv("audit.action", "order.created"), kv("audit.resource_id", orderId)] });
  emitSpanLogs(audit, ctx);
}

// ------ Scenario 4: Add to Cart ------
function scenarioAddToCart() {
  const ctx = randomUserCtx();
  const tId = traceId();
  const now = nowMs();
  let t = now;
  const productId = pick(PRODUCT_IDS);

  const gateway = buildSpan({ tId, parentId: "", service: svc("api-gateway"), name: "POST /api/v2/cart/items", kind: 1, startMs: t, durationMs: randBetween(40, 100), userCtx: ctx, attributes: [...httpAttrs("POST", "/api/v2/cart/items", 200, "api.shopexample.com", 443), kv("product.id", productId)] });
  emitSpanLogs(gateway, ctx);

  t += 2;
  const cart = buildSpan({ tId, parentId: gateway.spanId, service: svc("cart-service"), name: "POST /internal/carts/{userId}/items", kind: 1, startMs: t, durationMs: randBetween(25, 70), userCtx: ctx, attributes: httpAttrs("POST", `/internal/carts/${ctx.userId}/items`, 200, "cart-svc", 3002) });
  emitSpanLogs(cart, ctx, [{ severity: "INFO", body: `Adding product ${productId} to cart for user ${ctx.userId}` }]);

  // inventory check
  t += 3;
  const inv = buildSpan({ tId, parentId: cart.spanId, service: svc("inventory-service"), name: "Inventory.CheckAvailability", kind: 1, startMs: t, durationMs: randBetween(5, 15), userCtx: ctx, attributes: [...rpcAttrs("grpc", "InventoryService", "CheckAvailability"), kv("inventory.product_id", productId), kv("inventory.available", Math.floor(randBetween(3, 500)))] });
  emitSpanLogs(inv, ctx);

  const invCache = buildSpan({ tId, parentId: inv.spanId, service: svc("inventory-service"), name: "GET inventory cache", kind: 2, startMs: t + 1, durationMs: randBetween(1, 3), userCtx: ctx, attributes: [...dbAttrs("redis", `GET inventory:${productId}`, "inventory_cache"), kv("cache.hit", true)] });

  // pricing
  t += 12;
  const pricing = buildSpan({ tId, parentId: cart.spanId, service: svc("pricing-service"), name: "Pricing.Get", kind: 1, startMs: t, durationMs: randBetween(5, 15), userCtx: ctx, attributes: [...rpcAttrs("grpc", "PricingService", "Get"), kv("pricing.product_id", productId), kv("pricing.price", Math.floor(randBetween(9_99, 299_99)) / 100), kv("pricing.currency", "USD")] });
  emitSpanLogs(pricing, ctx);

  // tax preview
  t += 18;
  const tax = buildSpan({ tId, parentId: cart.spanId, service: svc("tax-service"), name: "Tax.Preview", kind: 1, startMs: t, durationMs: randBetween(3, 10), userCtx: ctx, attributes: [...rpcAttrs("grpc", "TaxService", "Preview"), kv("tax.jurisdiction", pick(["US-CA", "US-NY", "US-TX", "US-WA"]))] });

  // DB write
  t += 25;
  const cartDb = buildSpan({ tId, parentId: cart.spanId, service: svc("cart-service"), name: "INSERT cart_items", kind: 2, startMs: t, durationMs: randBetween(2, 8), userCtx: ctx, attributes: dbAttrs("postgresql", `INSERT INTO cart_items (user_id, product_id, quantity) VALUES ('${ctx.userId}', '${productId}', 1) ON CONFLICT DO UPDATE SET quantity = quantity + 1`, "cart_items") });

  // analytics
  t = gateway.endMs - 5;
  const analytics = buildSpan({ tId, parentId: gateway.spanId, service: svc("analytics-service"), name: "Analytics.Track", kind: 1, startMs: t, durationMs: randBetween(2, 6), userCtx: ctx, attributes: [...rpcAttrs("grpc", "AnalyticsService", "Track"), kv("analytics.event_type", "product_added_to_cart"), kv("analytics.product_id", productId)] });
}

// ------ Scenario 5: Upload Profile Picture ------
function scenarioUploadProfilePic() {
  const ctx = randomUserCtx();
  const tId = traceId();
  const now = nowMs();
  let t = now;
  const fileSize = Math.floor(randBetween(500_000, 8_000_000));

  const gateway = buildSpan({ tId, parentId: "", service: svc("api-gateway"), name: "PUT /api/v2/users/me/avatar", kind: 1, startMs: t, durationMs: randBetween(200, 600), userCtx: ctx, attributes: [...httpAttrs("PUT", "/api/v2/users/me/avatar", 200, "api.shopexample.com", 443), kv("http.request_content_length", fileSize)] });
  emitSpanLogs(gateway, ctx);

  t += 3;
  const profileSvc = buildSpan({ tId, parentId: gateway.spanId, service: svc("profile-service"), name: "POST /internal/profiles/{userId}/avatar", kind: 1, startMs: t, durationMs: randBetween(180, 550), userCtx: ctx, attributes: httpAttrs("POST", `/internal/profiles/${ctx.userId}/avatar`, 200, "profile-svc", 3001) });
  emitSpanLogs(profileSvc, ctx, [{ severity: "INFO", body: `Processing avatar upload for ${ctx.userId}, size=${fileSize} bytes` }]);

  // file storage upload
  t += 5;
  const fileStore = buildSpan({ tId, parentId: profileSvc.spanId, service: svc("file-storage-service"), name: "Storage.Upload", kind: 1, startMs: t, durationMs: randBetween(40, 150), userCtx: ctx, attributes: [...rpcAttrs("grpc", "StorageService", "Upload"), kv("storage.bucket", "user-avatars"), kv("storage.key", `avatars/${ctx.userId}/original.jpg`), kv("storage.size_bytes", fileSize), kv("storage.content_type", "image/jpeg")] });
  emitSpanLogs(fileStore, ctx, [{ severity: "INFO", body: `Uploaded file to s3://user-avatars/avatars/${ctx.userId}/original.jpg` }]);

  // S3 PUT
  const s3Put = buildSpan({ tId, parentId: fileStore.spanId, service: svc("file-storage-service"), name: "HTTP PUT s3.amazonaws.com", kind: 2, startMs: t + 3, durationMs: randBetween(20, 100), userCtx: ctx, attributes: [kv("http.method", "PUT"), kv("http.url", `https://user-avatars.s3.amazonaws.com/avatars/${ctx.userId}/original.jpg`), kv("http.status_code", 200), kv("net.peer.name", "s3.amazonaws.com")] });

  // image processing
  t += 155;
  const imgProc = buildSpan({ tId, parentId: profileSvc.spanId, service: svc("image-processor"), name: "Image.Process", kind: 1, startMs: t, durationMs: randBetween(80, 250), userCtx: ctx, attributes: [...rpcAttrs("grpc", "ImageProcessor", "Process"), kv("image.width", 2048), kv("image.height", 2048), kv("image.format", "jpeg"), kv("image.operations", "resize,crop,optimize")] });
  emitSpanLogs(imgProc, ctx, [
    { severity: "INFO", body: `Processing image: 2048x2048 JPEG, operations=[resize, crop, optimize]` },
    { severity: "DEBUG", body: `Generated thumbnails: 64x64, 128x128, 256x256, 512x512` },
  ]);

  // image → generate thumbnails (multiple sizes)
  for (const size of [64, 128, 256, 512]) {
    buildSpan({ tId, parentId: imgProc.spanId, service: svc("image-processor"), name: `resize_${size}x${size}`, kind: 0, startMs: t + 5 + size / 10, durationMs: randBetween(10, 40), userCtx: ctx, attributes: [kv("image.output_width", size), kv("image.output_height", size), kv("image.output_format", "webp")] });
  }

  // update user profile
  t += 260;
  const userUpdate = buildSpan({ tId, parentId: profileSvc.spanId, service: svc("user-service"), name: "PATCH /internal/users/{userId}", kind: 1, startMs: t, durationMs: randBetween(5, 15), userCtx: ctx, attributes: httpAttrs("PATCH", `/internal/users/${ctx.userId}`, 200, "user-svc", 8083) });
  const userDb = buildSpan({ tId, parentId: userUpdate.spanId, service: svc("user-service"), name: "UPDATE user_profiles", kind: 2, startMs: t + 1, durationMs: randBetween(2, 6), userCtx: ctx, attributes: dbAttrs("postgresql", `UPDATE user_profiles SET avatar_url = 'https://cdn.shopexample.com/avatars/${ctx.userId}/256.webp' WHERE user_id = '${ctx.userId}'`, "user_profiles") });

  // cache invalidation
  t += 16;
  buildSpan({ tId, parentId: profileSvc.spanId, service: svc("cache-service"), name: "DEL cache", kind: 2, startMs: t, durationMs: randBetween(1, 3), userCtx: ctx, attributes: dbAttrs("redis", `DEL user:profile:${ctx.userId}`, "profile_cache") });
}

// ------ Scenario 6: Write Review ------
function scenarioWriteReview() {
  const ctx = randomUserCtx();
  const tId = traceId();
  const now = nowMs();
  let t = now;
  const productId = pick(PRODUCT_IDS);
  const rating = Math.floor(randBetween(1, 5.99));

  const gateway = buildSpan({ tId, parentId: "", service: svc("api-gateway"), name: "POST /api/v2/products/{id}/reviews", kind: 1, startMs: t, durationMs: randBetween(80, 200), userCtx: ctx, attributes: [...httpAttrs("POST", `/api/v2/products/${productId}/reviews`, 201, "api.shopexample.com", 443), kv("product.id", productId)] });
  emitSpanLogs(gateway, ctx);

  t += 2;
  const review = buildSpan({ tId, parentId: gateway.spanId, service: svc("review-service"), name: "POST /internal/reviews", kind: 1, startMs: t, durationMs: randBetween(50, 150), userCtx: ctx, attributes: [...httpAttrs("POST", "/internal/reviews", 201, "review-svc", 3005), kv("review.rating", rating), kv("review.product_id", productId)] });
  emitSpanLogs(review, ctx, [{ severity: "INFO", body: `User ${ctx.userId} submitted ${rating}-star review for product ${productId}` }]);

  // content moderation (fraud)
  t += 5;
  const moderation = buildSpan({ tId, parentId: review.spanId, service: svc("fraud-detection-service"), name: "ContentModeration.Check", kind: 1, startMs: t, durationMs: randBetween(15, 40), userCtx: ctx, attributes: [...rpcAttrs("grpc", "ContentModeration", "Check"), kv("moderation.type", "review"), kv("moderation.result", "approved"), kv("moderation.confidence", Math.random() * 0.3 + 0.7)] });
  emitSpanLogs(moderation, ctx, [{ severity: "INFO", body: `Content moderation: review approved (confidence=0.94)` }]);

  // DB insert
  t += 45;
  const reviewDb = buildSpan({ tId, parentId: review.spanId, service: svc("review-service"), name: "INSERT reviews", kind: 2, startMs: t, durationMs: randBetween(3, 10), userCtx: ctx, attributes: dbAttrs("postgresql", `INSERT INTO reviews (user_id, product_id, rating, body) VALUES ('${ctx.userId}', '${productId}', ${rating}, '...')`, "reviews") });

  // update product rating (catalog)
  t += 15;
  const catalogUpdate = buildSpan({ tId, parentId: review.spanId, service: svc("catalog-service"), name: "Catalog.UpdateRating", kind: 1, startMs: t, durationMs: randBetween(8, 20), userCtx: ctx, attributes: [...rpcAttrs("grpc", "CatalogService", "UpdateRating"), kv("catalog.product_id", productId), kv("catalog.new_avg_rating", Math.floor(randBetween(35, 49)) / 10)] });

  // notification
  t += 25;
  const notif = buildSpan({ tId, parentId: review.spanId, service: svc("notification-service"), name: "Notification.ReviewPosted", kind: 1, startMs: t, durationMs: randBetween(5, 15), userCtx: ctx, attributes: rpcAttrs("grpc", "NotificationService", "ReviewPosted") });

  // analytics
  t = gateway.endMs - 6;
  const analytics = buildSpan({ tId, parentId: gateway.spanId, service: svc("analytics-service"), name: "Analytics.Track", kind: 1, startMs: t, durationMs: randBetween(2, 5), userCtx: ctx, attributes: [...rpcAttrs("grpc", "AnalyticsService", "Track"), kv("analytics.event_type", "review_submitted")] });
}

// ------ Scenario 7: Check Order Status ------
function scenarioCheckOrderStatus() {
  const ctx = randomUserCtx();
  const tId = traceId();
  const now = nowMs();
  let t = now;
  const orderId = ORDER_IDS();

  const gateway = buildSpan({ tId, parentId: "", service: svc("api-gateway"), name: "GET /api/v2/orders/{orderId}", kind: 1, startMs: t, durationMs: randBetween(30, 80), userCtx: ctx, attributes: [...httpAttrs("GET", `/api/v2/orders/${orderId}`, 200, "api.shopexample.com", 443), kv("order.id", orderId)] });
  emitSpanLogs(gateway, ctx);

  // cache check
  t += 1;
  const cacheHit = Math.random() > 0.6;
  const cache = buildSpan({ tId, parentId: gateway.spanId, service: svc("cache-service"), name: "GET cache", kind: 2, startMs: t, durationMs: randBetween(1, 3), userCtx: ctx, attributes: [...dbAttrs("redis", `GET order:${orderId}`, "order_cache"), kv("cache.hit", cacheHit)] });
  emitSpanLogs(cache, ctx, [{ severity: "DEBUG", body: `Cache ${cacheHit ? "HIT" : "MISS"} for order ${orderId}` }]);

  if (!cacheHit) {
    t += 3;
    const orderSvc = buildSpan({ tId, parentId: gateway.spanId, service: svc("order-service"), name: "Order.Get", kind: 1, startMs: t, durationMs: randBetween(10, 30), userCtx: ctx, attributes: [...rpcAttrs("grpc", "OrderService", "Get"), kv("order.id", orderId), kv("order.status", pick(["confirmed", "processing", "shipped", "delivered"]))] });
    emitSpanLogs(orderSvc, ctx);

    const orderDb = buildSpan({ tId, parentId: orderSvc.spanId, service: svc("order-service"), name: "SELECT orders", kind: 2, startMs: t + 1, durationMs: randBetween(2, 8), userCtx: ctx, attributes: dbAttrs("postgresql", `SELECT * FROM orders WHERE id = '${orderId}' AND user_id = '${ctx.userId}'`, "orders") });

    // shipping status
    t += 15;
    const ship = buildSpan({ tId, parentId: gateway.spanId, service: svc("shipping-service"), name: "Shipping.GetStatus", kind: 1, startMs: t, durationMs: randBetween(10, 30), userCtx: ctx, attributes: [...rpcAttrs("grpc", "ShippingService", "GetStatus"), kv("shipping.carrier", pick(["ups", "fedex", "usps"])), kv("shipping.status", pick(["in_transit", "out_for_delivery", "delivered"]))] });
    emitSpanLogs(ship, ctx);

    // cache write
    t += 32;
    buildSpan({ tId, parentId: gateway.spanId, service: svc("cache-service"), name: "SET cache", kind: 2, startMs: t, durationMs: randBetween(1, 3), userCtx: ctx, attributes: [...dbAttrs("redis", `SET order:${orderId} ... EX 60`, "order_cache"), kv("cache.ttl_seconds", 60)] });
  }
}

// ------ Scenario 8: Health Check / Config Fetch (background) ------
function scenarioConfigFetch() {
  const ctx = randomUserCtx();
  const tId = traceId();
  const now = nowMs();
  const serviceName = pick(SERVICE_DEFS.filter(s => !["config-service", "feature-flag-service"].includes(s.name)));

  const configFetch = buildSpan({ tId, parentId: "", service: serviceName, name: "Config.Refresh", kind: 2, startMs: now, durationMs: randBetween(3, 15), userCtx: ctx, attributes: [...rpcAttrs("grpc", "ConfigService", "GetConfig"), kv("config.version", `v${Math.floor(randBetween(100, 300))}`)] });
  emitSpanLogs(configFetch, ctx, [{ severity: "DEBUG", body: `Refreshed configuration from config-service` }]);

  const configSvc = buildSpan({ tId, parentId: configFetch.spanId, service: svc("config-service"), name: "Config.Get", kind: 1, startMs: now + 1, durationMs: randBetween(2, 10), userCtx: ctx, attributes: rpcAttrs("grpc", "ConfigService", "Get") });
}

// ---------------------------------------------------------------------------
// Metrics generation
// ---------------------------------------------------------------------------

interface MetricDef {
  name: string;
  description: string;
  unit: string;
  type: "gauge" | "sum" | "histogram";
  services: string[];
  generate: (service: ServiceDef, timeMs: number) => any;
}

const METRIC_DEFS: MetricDef[] = [
  {
    name: "http.server.request.duration",
    description: "Duration of HTTP server requests",
    unit: "ms",
    type: "histogram",
    services: ["api-gateway", "auth-service", "user-service", "order-service", "cart-service", "catalog-service", "search-service", "profile-service", "review-service"],
    generate: (svc, timeMs) => ({
      startTimeUnixNano: toNano(timeMs - 10000),
      timeUnixNano: toNano(timeMs),
      count: Math.floor(randBetween(50, 500)),
      sum: randBetween(2000, 50000),
      min: randBetween(1, 10),
      max: randBetween(200, 2000),
      bucketCounts: [
        Math.floor(randBetween(5, 50)), Math.floor(randBetween(20, 100)),
        Math.floor(randBetween(50, 200)), Math.floor(randBetween(30, 150)),
        Math.floor(randBetween(10, 50)), Math.floor(randBetween(2, 20)),
        Math.floor(randBetween(0, 5)),
      ],
      explicitBounds: [5, 10, 25, 50, 100, 250, 500],
      attributes: [kv("http.method", pick(["GET", "POST", "PUT"])), kv("http.route", pick(["/api/v2/orders", "/api/v2/users", "/api/v2/products", "/api/v2/cart"]))],
    }),
  },
  {
    name: "http.server.active_requests",
    description: "Number of active HTTP requests",
    unit: "{requests}",
    type: "gauge",
    services: ["api-gateway", "auth-service", "user-service", "order-service", "cart-service"],
    generate: (svc, timeMs) => ({
      timeUnixNano: toNano(timeMs),
      asDouble: Math.floor(randBetween(2, 80)),
      attributes: [],
    }),
  },
  {
    name: "process.runtime.jvm.memory.usage",
    description: "JVM memory usage",
    unit: "By",
    type: "gauge",
    services: ["auth-service", "user-service", "order-service", "payment-service", "inventory-service", "catalog-service", "audit-service"],
    generate: (svc, timeMs) => ({
      timeUnixNano: toNano(timeMs),
      asDouble: Math.floor(randBetween(200_000_000, 800_000_000)),
      attributes: [kv("jvm.memory.type", pick(["heap", "non_heap"])), kv("jvm.memory.pool.name", pick(["G1 Eden Space", "G1 Old Gen", "G1 Survivor Space", "Metaspace"]))],
    }),
  },
  {
    name: "process.runtime.go.goroutines",
    description: "Number of goroutines",
    unit: "{goroutines}",
    type: "gauge",
    services: ["api-gateway", "rate-limiter", "pricing-service", "cache-service", "warehouse-service", "fulfillment-service", "config-service", "feature-flag-service", "tax-service"],
    generate: (svc, timeMs) => ({
      timeUnixNano: toNano(timeMs),
      asDouble: Math.floor(randBetween(20, 500)),
      attributes: [],
    }),
  },
  {
    name: "db.client.connections.usage",
    description: "Database connection pool usage",
    unit: "{connections}",
    type: "gauge",
    services: ["auth-service", "user-service", "order-service", "cart-service", "inventory-service", "review-service", "billing-service"],
    generate: (svc, timeMs) => ({
      timeUnixNano: toNano(timeMs),
      asDouble: Math.floor(randBetween(5, 45)),
      attributes: [kv("db.client.connections.state", pick(["idle", "used"])), kv("db.client.connections.pool.name", "default")],
    }),
  },
  {
    name: "rpc.server.duration",
    description: "Duration of RPC server calls",
    unit: "ms",
    type: "histogram",
    services: ["fraud-detection-service", "inventory-service", "payment-service", "shipping-service", "fulfillment-service", "loyalty-service", "notification-service", "billing-service", "tax-service"],
    generate: (svc, timeMs) => ({
      startTimeUnixNano: toNano(timeMs - 10000),
      timeUnixNano: toNano(timeMs),
      count: Math.floor(randBetween(20, 200)),
      sum: randBetween(500, 20000),
      min: randBetween(1, 5),
      max: randBetween(100, 500),
      bucketCounts: [
        Math.floor(randBetween(10, 60)), Math.floor(randBetween(20, 80)),
        Math.floor(randBetween(15, 60)), Math.floor(randBetween(5, 20)),
        Math.floor(randBetween(0, 5)),
      ],
      explicitBounds: [5, 10, 50, 100, 500],
      attributes: [kv("rpc.method", pick(["Get", "Create", "Update", "Delete", "Check"])), kv("rpc.grpc.status_code", 0)],
    }),
  },
  {
    name: "http.server.request.total",
    description: "Total HTTP requests",
    unit: "{requests}",
    type: "sum",
    services: ["api-gateway", "auth-service", "user-service", "order-service", "cart-service", "search-service"],
    generate: (svc, timeMs) => ({
      startTimeUnixNano: toNano(timeMs - 60000),
      timeUnixNano: toNano(timeMs),
      asDouble: Math.floor(randBetween(100, 5000)),
      attributes: [kv("http.method", pick(["GET", "POST"])), kv("http.status_code", weightedPick([200, 201, 400, 404, 500], [70, 10, 8, 7, 5]))],
    }),
  },
  {
    name: "messaging.consumer.lag",
    description: "Kafka consumer group lag",
    unit: "{messages}",
    type: "gauge",
    services: ["notification-service", "analytics-service"],
    generate: (svc, timeMs) => ({
      timeUnixNano: toNano(timeMs),
      asDouble: Math.floor(randBetween(0, 150)),
      attributes: [kv("messaging.destination", pick(["order.confirmed", "analytics.events", "inventory.updates"])), kv("messaging.consumer.group", `${svc.name}-cg`)],
    }),
  },
  {
    name: "process.cpu.utilization",
    description: "Process CPU utilization",
    unit: "1",
    type: "gauge",
    services: SERVICE_DEFS.slice(0, 20).map(s => s.name),
    generate: (svc, timeMs) => ({
      timeUnixNano: toNano(timeMs),
      asDouble: randBetween(0.02, 0.65),
      attributes: [],
    }),
  },
  {
    name: "process.memory.usage",
    description: "Process memory usage",
    unit: "By",
    type: "gauge",
    services: SERVICE_DEFS.slice(0, 20).map(s => s.name),
    generate: (svc, timeMs) => ({
      timeUnixNano: toNano(timeMs),
      asDouble: Math.floor(randBetween(50_000_000, 1_200_000_000)),
      attributes: [],
    }),
  },
];

function generateMetrics(): any {
  const now = nowMs();
  const resourceMetrics: any[] = [];

  for (const def of METRIC_DEFS) {
    for (const serviceName of def.services) {
      const service = svc(serviceName);
      if (!service) continue;

      const dataPoints = [];
      // 1-3 data points per metric per service
      const numPoints = Math.floor(randBetween(1, 3.99));
      for (let i = 0; i < numPoints; i++) {
        dataPoints.push(def.generate(service, now - i * 10000));
      }

      const metric: any = {
        name: def.name,
        description: def.description,
        unit: def.unit,
      };

      if (def.type === "histogram") {
        metric.histogram = {
          dataPoints,
          aggregationTemporality: 2, // CUMULATIVE
        };
      } else if (def.type === "sum") {
        metric.sum = {
          dataPoints,
          aggregationTemporality: 2,
          isMonotonic: true,
        };
      } else {
        metric.gauge = { dataPoints };
      }

      resourceMetrics.push({
        resource: makeResource(service),
        scopeMetrics: [{
          scope: makeScope(service),
          metrics: [metric],
        }],
      });
    }
  }

  return { resourceMetrics };
}

// ---------------------------------------------------------------------------
// OTLP export functions
// ---------------------------------------------------------------------------

function buildTracePayload(): any {
  const byServiceAndTrace = new Map<string, SpanBuilder[]>();
  for (const span of allSpans) {
    const key = `${span.service.name}::${span.traceId}`;
    if (!byServiceAndTrace.has(key)) byServiceAndTrace.set(key, []);
    byServiceAndTrace.get(key)!.push(span);
  }

  const byService = new Map<string, Map<string, SpanBuilder[]>>();
  for (const [key, spans] of byServiceAndTrace) {
    const serviceName = key.split("::")[0]!;
    if (!byService.has(serviceName)) byService.set(serviceName, new Map());
    byService.get(serviceName)!.set(key, spans);
  }

  const resourceSpans: any[] = [];
  for (const [serviceName, traceMap] of byService) {
    const service = svc(serviceName);
    const allSpansForService: any[] = [];

    for (const [, spans] of traceMap) {
      for (const s of spans) {
        allSpansForService.push({
          traceId: s.traceId,
          spanId: s.spanId,
          parentSpanId: s.parentSpanId || undefined,
          name: s.name,
          kind: s.kind + 1, // OTLP JSON uses 1-indexed kind
          startTimeUnixNano: toNano(s.startMs),
          endTimeUnixNano: toNano(s.endMs),
          status: s.status.code === 0
            ? { code: 0 }
            : { code: s.status.code, message: s.status.message },
          attributes: s.attributes,
          events: s.events,
          links: [],
        });
      }
    }

    resourceSpans.push({
      resource: makeResource(service),
      scopeSpans: [{
        scope: makeScope(service),
        spans: allSpansForService,
      }],
    });
  }

  return { resourceSpans };
}

function buildLogPayload(): any {
  const byService = new Map<string, any[]>();
  for (const log of allLogs) {
    const sn = log.service.name;
    if (!byService.has(sn)) byService.set(sn, []);
    byService.get(sn)!.push(log);
  }

  const resourceLogs: any[] = [];
  for (const [serviceName, logs] of byService) {
    const service = svc(serviceName);
    resourceLogs.push({
      resource: makeResource(service),
      scopeLogs: [{
        scope: makeScope(service),
        logRecords: logs.map((l) => ({
          timeUnixNano: l.timeUnixNano,
          observedTimeUnixNano: l.observedTimeUnixNano,
          severityNumber: l.severityNumber,
          severityText: l.severityText,
          body: l.body,
          attributes: l.attributes,
          traceId: l.traceId,
          spanId: l.spanId,
        })),
      }],
    });
  }

  return { resourceLogs };
}

async function sendPayload(path: string, body: any): Promise<void> {
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.error(`  [WARN] ${path} returned ${res.status}: ${await res.text()}`);
    }
  } catch (err: any) {
    console.error(`  [ERROR] ${path}: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

const SCENARIOS = [
  { fn: scenarioPlaceOrder, weight: 25, name: "Place Order" },
  { fn: scenarioProductSearch, weight: 30, name: "Product Search" },
  { fn: scenarioUserLogin, weight: 15, name: "User Login" },
  { fn: scenarioAddToCart, weight: 15, name: "Add to Cart" },
  { fn: scenarioCheckOrderStatus, weight: 8, name: "Check Order Status" },
  { fn: scenarioUploadProfilePic, weight: 3, name: "Upload Profile Pic" },
  { fn: scenarioWriteReview, weight: 4, name: "Write Review" },
];

const TOTAL_WEIGHT = SCENARIOS.reduce((a, s) => a + s.weight, 0);

function pickScenario() {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const s of SCENARIOS) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return SCENARIOS[0]!;
}

async function tick() {
  // Clear buffers
  allSpans.length = 0;
  allLogs.length = 0;

  // Generate 1-3 concurrent traces per tick
  const numTraces = Math.floor(randBetween(1, 3.99));
  const scenarioNames: string[] = [];
  for (let i = 0; i < numTraces; i++) {
    const s = pickScenario();
    scenarioNames.push(s.name);
    s.fn();
  }

  // Occasionally also generate a background config fetch
  if (Math.random() < 0.3) {
    scenarioConfigFetch();
    scenarioNames.push("Config Fetch");
  }

  // Send traces, logs, and metrics in parallel
  const tracePayload = buildTracePayload();
  const logPayload = buildLogPayload();
  const metricPayload = generateMetrics();

  const spanCount = allSpans.length;
  const logCount = allLogs.length;
  const metricCount = metricPayload.resourceMetrics.length;

  await Promise.all([
    sendPayload("/v1/traces", tracePayload),
    sendPayload("/v1/logs", logPayload),
    sendPayload("/v1/metrics", metricPayload),
  ]);

  const ts = new Date().toISOString().slice(11, 23);
  console.log(`[${ts}] Sent: ${spanCount} spans, ${logCount} logs, ${metricCount} metric streams | Scenarios: ${scenarioNames.join(", ")}`);
}

async function main() {
  console.log(`
╔══════════════════════════════════════════════════════════════╗
║          OpenTelemetry Demo Data Generator                  ║
║                                                             ║
║  Target:    ${BASE_URL.padEnd(46)}║
║  Rate:      ~${RATE} traces/sec${" ".repeat(38 - String(RATE).length)}║
║  Duration:  ${DURATION === 0 ? "unlimited" : `${DURATION}s`}${" ".repeat(DURATION === 0 ? 37 : 46 - String(DURATION).length - 1)}║
║  Services:  ${SERVICE_DEFS.length} microservices${" ".repeat(33 - String(SERVICE_DEFS.length).length)}║
║                                                             ║
║  Press Ctrl+C to stop                                       ║
╚══════════════════════════════════════════════════════════════╝
`);

  const intervalMs = 1000 / RATE;
  const startTime = Date.now();

  const run = async () => {
    if (DURATION > 0 && Date.now() - startTime > DURATION * 1000) {
      console.log("\nDuration reached. Stopping.");
      process.exit(0);
    }
    await tick();
    setTimeout(run, intervalMs);
  };

  await run();
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
