import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import next from "next";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(import.meta.dirname, "..");
const shutdownTimeoutMs = 10000;

function isMainModule() {
  return process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

/**
 * シグナル受信時に HTTPS 開発サーバーと Next.js アプリを安全に終了するハンドラを登録する。
 * @param {{
 *   app: { close?: () => Promise<void> | void };
 *   server: { close?: (cb: (error?: Error) => void) => void; closeAllConnections?: () => void };
 *   signals?: string[];
 *   timeoutMs?: number;
 *   processRef?: NodeJS.Process;
 *   setTimeoutRef?: typeof setTimeout;
 *   clearTimeoutRef?: typeof clearTimeout;
 *   consoleRef?: Pick<Console, "log" | "error">;
 *   closeServerRef?: (server: unknown) => Promise<void>;
 *   exitRef?: (code: number) => void;
 * }} options - シャットダウン制御およびテスト差し替え用オプション
 */
export function registerGracefulShutdown({
  app,
  server,
  signals = ["SIGINT", "SIGTERM"],
  timeoutMs = shutdownTimeoutMs,
  processRef = process,
  setTimeoutRef = setTimeout,
  clearTimeoutRef = clearTimeout,
  consoleRef = console,
  closeServerRef = closeServer,
  exitRef,
}) {
  let isShuttingDown = false;
  const resolvedExitRef = exitRef ?? processRef.exit.bind(processRef);

  const shutdown = async (signal) => {
    if (isShuttingDown) {
      return;
    }

    isShuttingDown = true;
    consoleRef.log(`Received ${signal}. Shutting down HTTPS dev server...`);
    const timeoutSignal = Symbol("shutdown-timeout");
    const timeoutMessage = `Graceful shutdown timed out after ${timeoutMs}ms.`;
    let timeoutId;

    try {
      await Promise.race([
        (async () => {
          await closeServerRef(server);
          await app.close?.();
        })(),
        new Promise((_, reject) => {
          timeoutId = setTimeoutRef(() => {
            server.closeAllConnections?.();
            reject(timeoutSignal);
          }, timeoutMs);
        }),
      ]);

      clearTimeoutRef(timeoutId);
      resolvedExitRef(0);
    } catch (error) {
      clearTimeoutRef(timeoutId);
      if (error === timeoutSignal) {
        consoleRef.error(timeoutMessage);
        resolvedExitRef(1);
        return;
      }
      server.closeAllConnections?.();
      consoleRef.error("Failed to shut down HTTPS dev server gracefully.", error);
      resolvedExitRef(1);
    }
  };

  for (const signal of signals) {
    processRef.on(signal, () => {
      void shutdown(signal);
    });
  }

  return shutdown;
}

export async function startDevHttpsServer() {
  const port = Number(process.env.HTTPS_PORT ?? 3000);
  const hostname = process.env.HTTPS_HOST ?? "127.0.0.1";
  const certFile = process.env.HTTPS_CERT_FILE ?? path.join(rootDir, "certs", "localhost.pem");
  const keyFile = process.env.HTTPS_KEY_FILE ?? path.join(rootDir, "certs", "localhost-key.pem");

  const app = next({ dev: true, hostname, port });
  const handle = app.getRequestHandler();

  if (!fs.existsSync(certFile) || !fs.existsSync(keyFile)) {
    console.error("HTTPS cert/key not found.");
    console.error("Expected:", certFile, keyFile);
    process.exit(1);
  }

  await app.prepare();

  const server = https.createServer(
    {
      cert: fs.readFileSync(certFile),
      key: fs.readFileSync(keyFile),
    },
    (req, res) => handle(req, res),
  );

  registerGracefulShutdown({ app, server });

  await new Promise((resolve, reject) => {
    const handleError = (error) => {
      server.off("error", handleError);
      reject(error);
    };

    server.once("error", handleError);
    server.listen(port, hostname, () => {
      server.off("error", handleError);
      console.log(`HTTPS dev server: https://${hostname}:${port}`);
      resolve();
    });
  });
}

if (isMainModule()) {
  await startDevHttpsServer();
}
