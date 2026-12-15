import type { Page, Request, Response } from "playwright";

const resourceTypes = new Set(["script", "stylesheet", "font", "xhr", "fetch"]);
const maxEntries = 50;

type NetworkFailure = {
  url: string;
  resourceType: string;
  status: number | null;
  error: string | null;
};

export type NetworkDiagnostics = {
  networkFailures: NetworkFailure[];
  omittedNetworkFailures: number;
};

export function collectNetworkFailures(page: Page, diagnostics: NetworkDiagnostics) {
  const httpFailures = new WeakSet<Request>();
  function record(request: Request, status: number | null, error: string | null) {
    const resourceType = request.resourceType();
    if (!resourceTypes.has(resourceType)) return;
    const url = URL.parse(request.url());
    if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return;
    if (diagnostics.networkFailures.length >= maxEntries) {
      diagnostics.omittedNetworkFailures++;
      return;
    }

    diagnostics.networkFailures.push({
      url: url.origin + url.pathname,
      resourceType,
      status,
      error,
    });
  }

  function onResponse(response: Response) {
    const status = response.status();
    if (status < 400) return;
    const request = response.request();
    httpFailures.add(request);
    record(request, status, null);
  }

  function onFailed(request: Request) {
    // Chromium can abort a resource after receiving a failing HTTP response.
    if (!httpFailures.has(request)) record(request, null, request.failure()?.errorText ?? "Request failed");
  }

  page.on("response", onResponse);
  page.on("requestfailed", onFailed);
  return () => {
    page.off("response", onResponse);
    page.off("requestfailed", onFailed);
  };
}
