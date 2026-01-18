import { Elysia } from "elysia";
import fs from "fs";
import path from "path";
import axios from "axios";
import { exec } from "child_process";
import { promisify } from "util";
import { staticPlugin } from "@elysiajs/static";

const execPromise = promisify(exec);
const app = new Elysia();

const youtubeDlPath = path.join(import.meta.dir, "yt-dlp_x86.exe");
const outputDir = path.join(import.meta.dir, "downloads");
if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir);

const publicDir = path.join(import.meta.dir, "public");

import YouTube_Music from "./api";

const yt = new YouTube_Music();
await yt.init();

async function downloadYoutubeDl() {
    const url =
        "https://github.com/yt-dlp/yt-dlp/releases/download/2025.08.11/yt-dlp_x86.exe";
    const response = await axios({
        url,
        method: "GET",
        responseType: "stream",
    });

    const writer = fs.createWriteStream(youtubeDlPath);
    response.data.pipe(writer);

    return new Promise<void>((resolve, reject) => {
        writer.on("finish", () => resolve());
        writer.on("error", () => reject());
    });
}

async function ensureYoutubeDl() {
    if (!fs.existsSync(youtubeDlPath)) {
        console.log("Downloading yt-dlp.exe...");
        await downloadYoutubeDl();
        console.log("yt-dlp.exe downloaded.");
    }
}

app.use(
    staticPlugin({
        assets: publicDir,
        prefix: "/",
    })
);

app.post("/home", async () => {
    const home = yt.getHomeSections();
    return home;
});

app.post("/search", async ({ body }: { body: { query: string } }) => {
    const { query } = body;
    if (!query) return { status: 400, body: { error: "Query is required" } };

    const results = await yt.search(query);
    return results;
});

app.post("/search/songs", async ({ body }: { body: { query: string } }) => {
    const { query } = body;
    const results = await yt.searchSongs(query);
    return results;
});

app.get("/song/:id", async ({ params }: { params: { id: string } }) => {
    const song = await yt.getSong(params.id);
    return song;
});

app.get("/audio/:file", async (ctx) => {
    try {
        const { params, set, request } = ctx; 
        const filePath = path.join(outputDir, params.file);

        if (!fs.existsSync(filePath)) {
            set.status = 404;
            return { error: "File not found" };
        }

        const stat = fs.statSync(filePath);
        const total = stat.size;

        let range: any = null;
        if (request) {
            if (typeof request.headers?.get === "function") {
                range = request.headers.get("range") || null;
            } else if (request.headers) {
                range =
                    (request.headers as any).range || request.headers["range"] || null;
            }
        }

        const ext = path.extname(filePath).toLowerCase();
        const mime =
            ext === ".mp3"
                ? "audio/mpeg"
                : ext === ".webm"
                ? "audio/webm"
                : ext === ".ogg"
                ? "audio/ogg"
                : ext === ".wav"
                ? "audio/wav"
                : "application/octet-stream";

        if (range) {
            const parts = range.replace(/bytes=/, "").split("-");
            let start = parseInt(parts[0], 10);
            let end = parts[1] ? parseInt(parts[1], 10) : total - 1;

            if (isNaN(start)) start = 0;
            if (isNaN(end) || end > total - 1) end = total - 1;
            if (start > end) {
                set.status = 416;
                set.headers = {
                    "Content-Range": `bytes */${total}`,
                };
                return "";
            }

            const chunksize = end - start + 1;
            const stream = fs.createReadStream(filePath, { start, end });

            set.status = 206; 
            set.headers = {
                "Content-Range": `bytes ${start}-${end}/${total}`,
                "Accept-Ranges": "bytes",
                "Content-Length": String(chunksize),
                "Content-Type": mime,
            };

            return stream;
        } else {
            set.headers = {
                "Content-Length": String(total),
                "Content-Type": mime,
                "Accept-Ranges": "bytes",
            };
            return fs.createReadStream(filePath);
        }
    } catch (err) {
        console.error("Audio route error:", err);
        ctx.set = ctx.set || {};
        ctx.set.status = 500;
        return { error: "Internal Server Error" };
    }
});

app.post(
    "/download",
    async ({ body }: { body: { url: string; quality?: string } }) => {
        const { url, quality } = body;
        if (!url) return { status: 400, body: { error: "URL is required" } };

        try {
            await ensureYoutubeDl();

            const song = await yt.getSong(url);

            const safeName = song.videoId;

            const outputFile = path.join(outputDir, `${safeName}.webm`);

            if (fs.existsSync(outputFile)) {
                console.log(
                    "File already exists, skipping download:",
                    outputFile
                );
                return {
                    success: true,
                    file: path.basename(outputFile),
                    title: song.name,
                    artist: song.artist.name,
                    duration: song.duration,
                    thumbnail: song.thumbnails[0].url,
                    cached: true,
                };
            }

            const format = quality || "bestaudio";
            await execPromise(
                `"${youtubeDlPath}" -f ${format} -o "${outputFile}" "${url}"`
            );

            return {
                success: true,
                file: path.basename(outputFile),
                title: song.name,
                artist: song.artist.name,
                duration: song.duration,
                thumbnail: song.thumbnails[0].url,
                cached: false,
            };
        } catch (error) {
            console.error(error);
            return { status: 500, body: { error: "Failed to download audio" } };
        }
    }
);

app.get("/audio-files", async () => {
    try {
        const files = fs
            .readdirSync(outputDir)
            .filter((file) => file.endsWith(".webm"));

        const songs = await Promise.all(
            files.map(async (file) => {
                const title = path.basename(file, ".webm");
                return {
                    file,
                    title,
                    url: `/downloads/${file}`,
                };
            })
        );

        return songs;
    } catch {
        return { status: 500, body: { error: "Failed to list files" } };
    }
});

app.listen(3000, () => {
    console.log("Server running on http://localhost:3000");
});
