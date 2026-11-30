import z from "@deepseek-ai/schemastery";
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";
import { WebError } from "@deepseek-ai/dsh-web";

/** Stable id this provider registers under with ctx.web. */
const TINYFISH_PROVIDER_ID = "tinyfish";
/** TinyFish Search API endpoint (GET, X-API-Key header). */
const TINYFISH_DEFAULT_BASE_URL = "https://api.search.tinyfish.ai";
/** TinyFish Fetch API endpoint (POST, X-API-Key header); same key as Search. */
const TINYFISH_DEFAULT_FETCH_URL = "https://api.fetch.tinyfish.ai";
/** Default environment variable that holds the TinyFish API key. */
const TINYFISH_DEFAULT_KEY_ENV = "TINYFISH_API_KEY";
/** Fetched page cap in characters, the same default as dsh's own http fetch provider. */
const DEFAULT_MAX_BODY_CHARS = 100_000;
/** TinyFish Fetch per-URL errors that a more precise dsh WebError code describes. */
const FETCH_ERROR_CODES = {
	invalid_url: "WEB_INVALID_URL",
	invalid_redirect_url: "WEB_REDIRECT_BLOCKED",
	timeout: "WEB_FETCH_TIMEOUT",
	content_too_large: "WEB_FETCH_TOO_LARGE",
};
/** Attribution header sent on every request. */
const USER_AGENT = "deepseek-harness/0.0.1 web-search-tinyfish";

/**
 * Map a TinyFish Search response to the portable search result. TinyFish returns no
 * generated answer, so `content` is omitted. Sources are deduplicated by URL; the web
 * service enforces the final maxResults truncation.
 */
export function mapTinyFishResponse(body) {
	const results = Array.isArray(body?.results) ? body.results : null;
	if (results === null) {
		throw new WebError("TinyFish returned no results array", "WEB_PROVIDER_ERROR");
	}
	const seen = new Set();
	const sources = [];
	for (const item of results) {
		const url = typeof item?.url === "string" ? item.url : "";
		if (url.length === 0 || seen.has(url)) continue;
		seen.add(url);
		const title = typeof item.title === "string" && item.title.length > 0 ? item.title : undefined;
		const snippet = typeof item.snippet === "string" && item.snippet.length > 0 ? item.snippet : undefined;
		const publishedAt = typeof item.date === "string" && item.date.length > 0 ? item.date : undefined;
		sources.push({
			url,
			...(title !== undefined ? { title } : {}),
			...(snippet !== undefined ? { snippet } : {}),
			...(publishedAt !== undefined ? { publishedAt } : {}),
		});
	}
	return { sources, truncated: false };
}

/**
 * Map a TinyFish Fetch response for one URL to the portable fetch result. TinyFish
 * renders the page and returns extracted markdown, so the body is `text` (dsh's
 * web_fetch shows text as is and converts only `html`). An upstream HTTP error is the
 * page's state, as with dsh's http provider: a result with that status, not an error.
 */
export function mapTinyFishFetchResponse(body, requestUrl, maxBodyChars) {
	const result = Array.isArray(body?.results) ? body.results[0] : undefined;
	if (result !== undefined) {
		const content = typeof result.text === "string" ? result.text : "";
		const finalUrl = typeof result.final_url === "string" && result.final_url.length > 0 ? result.final_url : requestUrl;
		return {
			url: finalUrl,
			statusCode: 200,
			body: { kind: "text", content: content.slice(0, maxBodyChars) },
			truncated: content.length > maxBodyChars,
		};
	}
	const error = Array.isArray(body?.errors) ? body.errors[0] : undefined;
	if (error === undefined) {
		throw new WebError("TinyFish fetch returned neither a result nor an error", "WEB_PROVIDER_ERROR");
	}
	const kind = typeof error.error === "string" ? error.error : "unknown_error";
	if (typeof error.status === "number" && (kind === "target_http_error" || kind === "page_not_found")) {
		return {
			url: requestUrl,
			statusCode: error.status,
			body: { kind: "text", content: `The site answered HTTP ${error.status} (${kind}).` },
			truncated: false,
		};
	}
	throw new WebError(`TinyFish could not fetch ${requestUrl}: ${kind}`, FETCH_ERROR_CODES[kind] ?? "WEB_PROVIDER_ERROR");
}

/** TinyFish search provider. Each search is one GET request. */
export class TinyFishSearchProvider {
	id = TINYFISH_PROVIDER_ID;

	/** @param resolveOptions snapshot of the current config, read at each operation's entry */
	constructor(resolveOptions) {
		this.resolveOptions = resolveOptions;
	}

	available() {
		const options = this.resolveOptions();
		return (options.apiKey?.length ?? 0) > 0 || options.resolveApiKey !== undefined;
	}

	async search(request, signal) {
		const options = this.resolveOptions();
		const apiKey = await resolveKey(options, signal);
		throwIfAborted(signal);

		const url = new URL(options.baseURL);
		url.searchParams.set("query", request.query);
		if (options.location) url.searchParams.set("location", options.location);
		if (options.language) url.searchParams.set("language", options.language);

		const body = await requestJson("search", url, {
			method: "GET",
			headers: { "x-api-key": apiKey },
		}, signal);
		return mapTinyFishResponse(body);
	}
}

/** TinyFish fetch provider. Each fetch is one POST for one URL, returned as markdown. */
export class TinyFishFetchProvider {
	id = TINYFISH_PROVIDER_ID;

	/** @param resolveOptions snapshot of the current config, read at each operation's entry */
	constructor(resolveOptions) {
		this.resolveOptions = resolveOptions;
	}

	available() {
		const options = this.resolveOptions();
		return (options.apiKey?.length ?? 0) > 0 || options.resolveApiKey !== undefined;
	}

	async fetch(request, signal) {
		const options = this.resolveOptions();
		const apiKey = await resolveKey(options, signal);
		throwIfAborted(signal);

		const body = await requestJson("fetch", options.fetchURL, {
			method: "POST",
			headers: { "x-api-key": apiKey, "content-type": "application/json" },
			body: JSON.stringify({ urls: [request.url], format: "markdown" }),
		}, signal);
		return mapTinyFishFetchResponse(body, request.url, options.maxBodyChars);
	}
}

/**
 * Call one TinyFish API and return its parsed JSON body. Transport failures, HTTP errors
 * (with TinyFish's message and a recovery hint) and unreadable bodies become WebErrors.
 */
async function requestJson(api, url, init, signal) {
	let response;
	try {
		response = await fetch(url, {
			...init,
			redirect: "error",
			headers: { ...init.headers, accept: "application/json", "user-agent": USER_AGENT },
			...(signal !== undefined ? { signal } : {}),
		});
	} catch (error) {
		if (signal?.aborted === true || isAbortError(error)) throw abortedError(signal, error);
		throw new WebError(`TinyFish ${api} request failed: ${String(error)}`, "WEB_PROVIDER_ERROR", { cause: error });
	}

	if (!response.ok) {
		let detail = "";
		try {
			const parsed = await response.json();
			const message = typeof parsed?.error === "string" ? parsed.error : parsed?.error?.message ?? parsed?.message;
			if (typeof message === "string" && message.length > 0) detail = `: ${message}`;
		} catch (error) {
			if (signal?.aborted === true || isAbortError(error)) throw abortedError(signal, error);
		}
		throw new WebError(`TinyFish ${api} API error (HTTP ${response.status})${detail}${hintFor(response.status)}`, "WEB_PROVIDER_ERROR");
	}

	try {
		return await response.json();
	} catch (error) {
		if (signal?.aborted === true || isAbortError(error)) throw abortedError(signal, error);
		throw new WebError(`TinyFish returned an unprocessable response body: ${String(error)}`, "WEB_PROVIDER_ERROR", { cause: error });
	}
}

/** Recovery hint for documented TinyFish status codes. */
function hintFor(status) {
	if (status === 401) return ". The API key is missing or invalid; check the TinyFish key configuration.";
	if (status === 402) return ". TinyFish reports no remaining credits; the user must add funds or wait for the daily reset.";
	if (status === 429) return ". TinyFish rate limit reached; retry later.";
	return "";
}

/**
 * Resolve the API key for one request: a literal config value wins, then the credentials
 * service, then the launching environment. A missing key fails with a structured error.
 */
async function resolveKey(options, signal) {
	throwIfAborted(signal);
	if (options.apiKey !== undefined && options.apiKey.length > 0) return options.apiKey;
	const resolved = options.resolveApiKey === undefined ? undefined : await resolveCredential(options.resolveApiKey, signal);
	if (resolved !== undefined && resolved.length > 0) return resolved;
	throw new WebError(
		`TinyFish has no API key for "${options.apiKeyEnv}"; store it through the credentials service, export it in the launching environment, or set a literal "apiKey" in the web-search-tinyfish config`,
		"WEB_PROVIDER_CREDENTIAL_MISSING",
	);
}

async function resolveCredential(resolve, signal) {
	throwIfAborted(signal);
	try {
		return await resolve();
	} catch (error) {
		if (signal?.aborted === true || isAbortError(error)) throw abortedError(signal, error);
		throw new WebError(`TinyFish credential resolution failed: ${String(error)}`, "WEB_PROVIDER_ERROR", { cause: error });
	}
}

function throwIfAborted(signal) {
	if (signal?.aborted === true) throw abortedError(signal);
}

function abortedError(signal, fallback) {
	return new WebError("TinyFish request aborted", "WEB_ABORTED", { cause: signal?.aborted === true ? signal.reason : fallback });
}

function isAbortError(error) {
	return error instanceof DOMException && error.name === "AbortError";
}

/** Cordis plugin name used by loader diagnostics. */
export const name = "web-search-tinyfish";
/** The web seam this provider registers into. */
export const inject = ["web"];

export const Config = z.object({
	apiKey: z.string().role("secret").volatile(),
	apiKeyEnv: z.string().role("credential-ref").default(TINYFISH_DEFAULT_KEY_ENV).volatile(),
	baseURL: z.string().default(TINYFISH_DEFAULT_BASE_URL).volatile(),
	fetchURL: z.string().default(TINYFISH_DEFAULT_FETCH_URL).volatile(),
	maxBodyChars: z.natural().default(DEFAULT_MAX_BODY_CHARS).volatile(),
	location: z.string().volatile(),
	language: z.string().volatile(),
});

/** Project one resolved config section into the options a search or fetch is served with. */
function resolveOptions(ctx, config) {
	const apiKeyEnv = credentialRef(config.apiKeyEnv);
	const literalApiKey = config.apiKey !== undefined && config.apiKey.length > 0 ? config.apiKey : undefined;
	return {
		...(literalApiKey === undefined ? {} : { apiKey: literalApiKey }),
		resolveApiKey: async () => {
			const credentials = ctx.get("credentials");
			if (credentials !== undefined) return (await credentials.resolve(apiKeyEnv))?.value;
			const ambient = launchEnvironmentOf(ctx).get(apiKeyEnv);
			return ambient !== undefined && ambient.value.length > 0 ? ambient.value : undefined;
		},
		apiKeyEnv: String(apiKeyEnv),
		baseURL: config.baseURL ?? TINYFISH_DEFAULT_BASE_URL,
		fetchURL: config.fetchURL ?? TINYFISH_DEFAULT_FETCH_URL,
		maxBodyChars: config.maxBodyChars ?? DEFAULT_MAX_BODY_CHARS,
		...(config.location ? { location: config.location } : {}),
		...(config.language ? { language: config.language } : {}),
	};
}

/** Register the TinyFish search and fetch providers with ctx.web. */
export function apply(ctx, config) {
	const options = () => resolveOptions(ctx, {
		apiKey: config.apiKey.get(),
		apiKeyEnv: config.apiKeyEnv.get(),
		baseURL: config.baseURL.get(),
		fetchURL: config.fetchURL.get(),
		maxBodyChars: config.maxBodyChars.get(),
		location: config.location.get(),
		language: config.language.get(),
	});
	ctx.web.registerSearchProvider(new TinyFishSearchProvider(options));
	ctx.web.registerFetchProvider(new TinyFishFetchProvider(options));
}
