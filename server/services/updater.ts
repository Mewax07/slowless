import { fetch } from "bun";
import { mkdir } from "fs/promises";
import { join } from "path";

export class UpdaterService {
    private binPath = join(process.cwd(), "bin");
    private exePath = join(this.binPath, "yt-dlp.exe");
    private downloadUrl = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";

    constructor() {
        this.init();
    }

    private async init() {
        await this.ensureBinDir();
        await this.checkAndDownload();
    }

    private async ensureBinDir() {
        await mkdir(this.binPath, { recursive: true });
    }

    public async checkAndDownload() {
        const file = Bun.file(this.exePath);

        if (await file.exists()) {
            console.log("Updater: yt-dlp.exe found");
            return;
        }

        console.log("Updater: yt-dlp.exe not found. Downloading...");

        try {
            const response = await fetch(this.downloadUrl);

            if (!response.ok) {
                throw new Error(`Failed to fetch yt-dlp: ${response.statusText}`);
            }

            await Bun.write(this.exePath, response);
            console.log("Updater: yt-dlp.exe downloaded successfully.");
        } catch (e) {
            console.error("Updater: Failed to download yt-dlp.exe", e);
        }
    }

    getBinaryPath() {
        return this.exePath;
    }
}

export const updater = new UpdaterService();
