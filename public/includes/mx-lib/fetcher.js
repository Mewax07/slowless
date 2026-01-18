/**
 * @typedef {Object} RequestOptions
 * @property {'GET'|'POST'|'PUT'|'PATCH'|'DELETE'} [method]
 * @property {any} [body]                        // objet => JSON ; FormData => multipart
 * @property {Record<string, any>} [query]       // sérialisé en ?a=1&b=2
 * @property {Record<string, string>} [headers]
 * @property {AbortSignal} [signal]
 * @property {'auto'|'json'|'text'|'blob'} [responseType] // auto = selon Content-Type
 * @property {number} [timeout]                 // ms ; par défaut 12000
 * @property {number} [retry]                   // nb de tentatives en cas d’échec réseau
 * @property {number} [retryDelay]              // ms entre tentatives
 * @property {Record<string, string|number>} [params] // substitutions :id dans l’URL
 */

class ApiError extends Error {
    /**
     * @param {string} message
     * @param {{status:number, url:string, details?:any}} info
     */
    constructor(message, { status, url, details }) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.url = url;
        this.details = details;
    }
}

/**
 * Client fetch “nice” : GET/POST faciles, timeout, retry, JSON auto, etc.
 */
export class ApiClient {
    /**
     * @param {{ baseUrl?: string, defaultHeaders?: Record<string,string>, logger?: {info:Function, warn:Function, error:Function}, credentials?: RequestCredentials }} opts
     */
    constructor({
        baseUrl = typeof window !== "undefined" ? window.location.origin : "",
        defaultHeaders = {},
        logger,
        credentials = "same-origin",
    } = {}) {
        this.baseUrl = baseUrl.replace(/\/+$/, "");
        this.defaultHeaders = defaultHeaders;
        this.logger = logger;
        this.credentials = credentials;
    }

    /**
     * @param {string} route ex: "search.songs" ou "/search/songs" ou "song/:id"
     * @param {Record<string, string|number>} [params]
     * @returns {string}
     */
    buildPath(route, params = {}) {
        const first = route.startsWith("/")
            ? route
            : "/" + route.replaceAll(".", "/");
        return first.replace(/:([A-Za-z0-9_]+)/g, (_, k) =>
            encodeURIComponent(params[k] ?? "")
        );
    }

    /**
     * @param {Record<string, any>} [query]
     * @returns {string}
     */
    toQuery(query = {}) {
        const sp = new URLSearchParams();
        for (const [k, v] of Object.entries(query)) {
            if (v === undefined || v === null) continue;
            if (Array.isArray(v)) v.forEach((x) => sp.append(k, String(x)));
            else if (typeof v === "object") sp.append(k, JSON.stringify(v));
            else sp.append(k, String(v));
        }
        const s = sp.toString();
        return s ? "?" + s : "";
    }

    /**
     * @private
     * @param {Response} res
     * @param {'auto'|'json'|'text'|'blob'} responseType
     */
    async parse(res, responseType) {
        const ct = res.headers.get("content-type") || "";
        if (responseType === "blob") return res.blob();
        if (responseType === "text") return res.text();
        if (responseType === "json") return res.json();
        // auto
        if (ct.includes("application/json")) return res.json();
        if (ct.includes("text/")) return res.text();
        return res.blob();
    }

    /**
     * @param {string} route
     * @param {RequestOptions} [opts]
     */
    async request(route, opts = {}) {
        const {
            method = "GET",
            body,
            query,
            headers = {},
            responseType = "auto",
            signal,
            timeout = 12000,
            retry = 0,
            retryDelay = 400,
            params = {},
        } = opts;

        const url =
            this.baseUrl + this.buildPath(route, params) + this.toQuery(query);
        const allHeaders = { ...this.defaultHeaders, ...headers };

        /** @type {RequestInit} */
        const init = {
            method,
            headers: allHeaders,
            credentials: this.credentials,
            signal,
        };

        if (body !== undefined && body !== null) {
            if (body instanceof FormData) {
                init.body = body; // le browser gère le boundary
            } else if (typeof body === "string" || body instanceof Blob) {
                init.body = body;
            } else {
                allHeaders["Content-Type"] ??= "application/json";
                init.body = JSON.stringify(body);
            }
        }

        const doFetch = async () => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeout);
            const compositeSignal = signal ? new AbortController() : null;

            // si on veut “combiné” les signaux, on peut relayer; simple: on donne controller.signal
            const usedSignal = controller.signal;
            init.signal = usedSignal;

            try {
                const res = await fetch(url, init);
                clearTimeout(timer);

                if (!res.ok) {
                    let details;
                    try {
                        details = await this.parse(res, "auto");
                    } catch {}
                    throw new ApiError(`HTTP ${res.status} on ${url}`, {
                        status: res.status,
                        url,
                        details,
                    });
                }
                return this.parse(res, responseType);
            } catch (err) {
                clearTimeout(timer);
                throw err;
            }
        };

        let lastErr;
        for (let attempt = 0; attempt <= retry; attempt++) {
            try {
                const out = await doFetch();
                this.logger?.info?.("[API]", method, url);
                return out;
            } catch (err) {
                lastErr = err;
                this.logger?.warn?.(
                    "[API:retry]",
                    method,
                    url,
                    "attempt",
                    attempt + 1,
                    "error:",
                    err?.message || err
                );
                if (attempt < retry) {
                    await new Promise((r) => setTimeout(r, retryDelay));
                    continue;
                }
                throw err;
            }
        }
        // unreachable
        throw lastErr;
    }

    /** @param {string} route @param {RequestOptions} [opts] */
    get(route, opts = {}) {
        return this.request(route, { ...opts, method: "GET" });
    }
    /** @param {string} route @param {RequestOptions} [opts] */
    post(route, opts = {}) {
        return this.request(route, { ...opts, method: "POST" });
    }
    /** @param {string} route @param {RequestOptions} [opts] */
    put(route, opts = {}) {
        return this.request(route, { ...opts, method: "PUT" });
    }
    /** @param {string} route @param {RequestOptions} [opts] */
    patch(route, opts = {}) {
        return this.request(route, { ...opts, method: "PATCH" });
    }
    /** @param {string} route @param {RequestOptions} [opts] */
    delete(route, opts = {}) {
        return this.request(route, { ...opts, method: "DELETE" });
    }
}

/**
 * Facade avec tes endpoints (ultra simple à utiliser).
 * @param {ApiClient} api
 */
export function makeServer(api) {
    return {
        /** @returns {Promise<any>} */
        home() {
            return api.post("home");
        },

        /** @param {string} query */
        search(query) {
            return api.post("search", { body: { query } });
        },

        /** @param {string} query */
        searchSongs(query) {
            return api.post("search.songs", { body: { query } });
        },

        /** @param {string} id */
        song(id) {
            return api.get("song/:id", { params: { id } });
        },

        /** @param {string} url @param {string} [quality] */
        download(url, quality) {
            return api.post("download", { body: { url, quality } });
        },

        /** @returns {Promise<any[]>} */
        audioFiles() {
            return api.get("audio-files");
        },
    };
}
