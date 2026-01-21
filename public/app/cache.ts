export class ImageCache {
    private cache: Map<string, string>;
    private maxEntries: number;

    constructor(maxEntries = 200) {
        this.cache = new Map();
        this.maxEntries = maxEntries;
    }

    get(url: string) {
        return this.cache.get(url) || null;
    }

    set(url: string, blobUrl: string) {
        if (this.cache.size >= this.maxEntries) {
            const firstKey = this.cache.keys().next().value;
            if (firstKey) {
                this.cache.delete(firstKey);
            }
        }
        this.cache.set(url, blobUrl);
    }

    public async fetchImage(url: string): Promise<string> {
        const cached = this.get(url);
        if (cached) {
            return cached;
        }

        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`Failed to fetch image: ${res.statusText}`);

            const blob = await res.blob();
            const blobUrl = URL.createObjectURL(blob);
            this.set(url, blobUrl);
            return blobUrl;
        } catch (err) {
            console.error("Image fetch failed:", err);
            return url;
        }
    }
}
