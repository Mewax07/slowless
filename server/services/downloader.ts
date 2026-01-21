import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { updater } from "./updater";

export class DownloaderService {
    private downloadsDir = join(process.cwd(), "downloads");

    constructor() {
        this.init();
    }

    private async init() {
        await mkdir(this.downloadsDir, { recursive: true });
    }

    public async download(videoId: string) {
        const outputTemplate = join(this.downloadsDir, "%(id)s.%(ext)s");
        const expectedFile = join(this.downloadsDir, `${videoId}.mp3`);

        if (await Bun.file(expectedFile).exists()) {
            console.log("Downloader: File aleady exists, skipping download:", videoId);
            return expectedFile;
        }

        const cmd = [
            updater.getBinaryPath(),
            "-x",
            "--audio-format",
            "mp3",
            "--audio-quality",
            "0",
            "--no-playlist",
            "--no-overwrites",
            "-o",
            outputTemplate,
            `https://www.youtube.com/watch?v=${videoId}`,
        ];

        const proc = Bun.spawn({
            cmd,
            stdout: "inherit",
            stderr: "inherit",
        });

        const exitCode = await proc.exited;

        if (exitCode !== 0) {
            throw new Error(`yt-dlp exited with code ${exitCode}`);
        }

        return expectedFile;
    }
}

export const downloader = new DownloaderService();
