import axios, { AxiosInstance } from "axios";
import { Cookie, CookieJar } from "tough-cookie";

import { FE_MUSIC_HOME } from "./constants";
import AlbumParser from "./parsers/AlbumParser";
import ArtistParser from "./parsers/ArtistParser";
import Parser from "./parsers/Parser";
import PlaylistParser from "./parsers/PlaylistParser";
import SearchParser from "./parsers/SearchParser";
import SongParser from "./parsers/SongParser";
import VideoParser from "./parsers/VideoParser";
import {
    AlbumDetailed,
    AlbumFull,
    ArtistDetailed,
    ArtistFull,
    HomeSection,
    PlaylistDetailed,
    PlaylistFull,
    SearchResult,
    SongDetailed,
    SongFull,
    UpNextsDetails,
    VideoDetailed,
    VideoFull,
} from "./types";
import { traverse, traverseList, traverseString } from "./utils/traverse";

axios.defaults.headers.common["Accept-Encoding"] = "gzip";

export default class YouTube_Music {
    private cookieJar: CookieJar;
    private config?: Record<string, string>;
    private client: AxiosInstance;

    public constructor() {
        this.cookieJar = new CookieJar();
        this.config = {};
        this.client = axios.create({
            baseURL: "https://music.youtube.com/",
            headers: {
                "User-Agent":
                    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_4) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/81.0.4044.129 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.5",
            },
            withCredentials: true,
        });

        this.client.interceptors.request.use((req) => {
            if (req.baseURL) {
                const cookieString = this.cookieJar.getCookieStringSync(
                    req.baseURL
                );
                if (cookieString) {
                    req.headers["cookie"] = cookieString;
                }
            }

            return req;
        });

        this.client.interceptors.response.use((res) => {
            if (res.headers && res.config.baseURL) {
                const cookieStrings = res.headers["set-cookie"] || [];
                for (const cookieString of cookieStrings) {
                    const cookie = Cookie.parse(cookieString);
                    if (cookie) {
                        this.cookieJar.setCookieSync(
                            cookie,
                            res.config.baseURL
                        );
                    }
                }
            }

            return res;
        });
    }

    public async init(opts?: { cookies?: string; GL?: string; HL?: string }) {
        const { cookies, GL, HL } = opts ?? {};

        if (cookies) {
            for (const cookieString of cookies.split(";")) {
                const cookie = Cookie.parse(`${cookieString}`);
                if (!cookie) return;

                this.cookieJar.setCookieSync(
                    cookie,
                    "https://www.youtube.com/"
                );
            }
        }

        const html = (await this.client.get("/")).data as string;
        const setConfigs = html.match(/ytcfg\.set\(.*\)/) || [];

        const configs = setConfigs
            .map((c) => c.slice(10, -1))
            .map((s) => {
                try {
                    return JSON.parse(s);
                } catch {
                    return null;
                }
            })
            .filter((j) => !!j);

        for (const config of configs) {
            this.config = {
                ...this.config,
                ...config,
            };
        }

        if (!this.config) {
            this.config = {};
        }

        if (GL) this.config.GL = GL;
        if (HL) this.config.HL = HL;
    }

    private async constructRequest(
        endpoint: string,
        body: Record<string, any> = {},
        query: Record<string, string> = {}
    ) {
        if (!this.config) {
            throw new Error(
                "API not initialized. Make sure to call the initialize() method first"
            );
        }

        const headers: Record<string, any> = {
            ...this.client.defaults.headers,
            "x-origin": this.client.defaults.baseURL,
            "X-Goog-Visitor-Id": this.config.VISITOR_DATA || "",
            "X-YouTube-Client-Name": this.config.INNERTUBE_CONTEXT_CLIENT_NAME,
            "X-YouTube-Client-Version": this.config.INNERTUBE_CLIENT_VERSION,
            "X-YouTube-Device": this.config.DEVICE,
            "X-YouTube-Page-CL": this.config.PAGE_CL,
            "X-YouTube-Page-Label": this.config.PAGE_BUILD_LABEL,
            "X-YouTube-Utc-Offset": String(-new Date().getTimezoneOffset()),
            "X-YouTube-Time-Zone": new Intl.DateTimeFormat().resolvedOptions()
                .timeZone,
        };

        const searchParams = new URLSearchParams({
            ...query,
            alt: "json",
            key: this.config.INNERTUBE_API_KEY!,
        });

        const res = await this.client.post(
            `youtubei/${
                this.config.INNERTUBE_API_VERSION
            }/${endpoint}?${searchParams.toString()}`,
            {
                context: {
                    capabilities: {},
                    client: {
                        clientName: this.config.INNERTUBE_CLIENT_NAME,
                        clientVersion: this.config.INNERTUBE_CLIENT_VERSION,
                        experimentIds: [],
                        experimentsToken: "",
                        gl: this.config.GL,
                        hl: this.config.HL,
                        locationInfo: {
                            locationPermissionAuthorizationStatus:
                                "LOCATION_PERMISSION_AUTHORIZATION_STATUS_UNSUPPORTED",
                        },
                        musicAppInfo: {
                            musicActivityMasterSwitch:
                                "MUSIC_ACTIVITY_MASTER_SWITCH_INDETERMINATE",
                            musicLocationMasterSwitch:
                                "MUSIC_LOCATION_MASTER_SWITCH_INDETERMINATE",
                            pwaInstallabilityStatus:
                                "PWA_INSTALLABILITY_STATUS_UNKNOWN",
                        },
                        utcOffsetMinutes: -new Date().getTimezoneOffset(),
                    },
                    request: {
                        internalExperimentFlags: [
                            {
                                key: "force_music_enable_outertube_tastebuilder_browse",
                                value: "true",
                            },
                            {
                                key: "force_music_enable_outertube_playlist_detail_browse",
                                value: "true",
                            },
                            {
                                key: "force_music_enable_outertube_search_suggestions",
                                value: "true",
                            },
                        ],
                        sessionIndex: {},
                    },
                    user: {
                        enableSafetyMode: false,
                    },
                },
                ...body,
            },
            {
                responseType: "json",
                headers,
            }
        );

        return "responseContext" in res.data ? res.data : res;
    }

    public async getSearchSuggestions(query: string): Promise<string[]> {
        return traverseList(
            await this.constructRequest("music/get_search_suggestions", {
                input: query,
            }),
            "query"
        );
    }

    public async search(query: string): Promise<SearchResult[]> {
        const searchData = await this.constructRequest("search", {
            query,
            params: null,
        });

        return traverseList(searchData, "musicResponsiveListItemRenderer")
            .map(SearchParser.parse)
            .filter(Boolean) as SearchResult[];
    }

    public async searchSongs(query: string): Promise<SongDetailed[]> {
        const searchData = await this.constructRequest("search", {
            query,
            params: "Eg-KAQwIARAAGAAgACgAMABqChAEEAMQCRAFEAo%3D",
        });

        return traverseList(searchData, "musicResponsiveListItemRenderer").map(
            SongParser.parseSearchResult
        );
    }

    public async searchVideos(query: string): Promise<VideoDetailed[]> {
        const searchData = await this.constructRequest("search", {
            query,
            params: "Eg-KAQwIABABGAAgACgAMABqChAEEAMQCRAFEAo%3D",
        });

        return traverseList(searchData, "musicResponsiveListItemRenderer").map(
            VideoParser.parseSearchResult
        );
    }

    public async searchArtists(query: string): Promise<ArtistDetailed[]> {
        const searchData = await this.constructRequest("search", {
            query,
            params: "Eg-KAQwIABAAGAAgASgAMABqChAEEAMQCRAFEAo%3D",
        });

        return traverseList(searchData, "musicResponsiveListItemRenderer").map(
            ArtistParser.parseSearchResult
        );
    }

    public async searchAlbums(query: string): Promise<AlbumDetailed[]> {
        const searchData = await this.constructRequest("search", {
            query,
            params: "Eg-KAQwIABAAGAEgACgAMABqChAEEAMQCRAFEAo%3D",
        });

        return traverseList(searchData, "musicResponsiveListItemRenderer").map(
            AlbumParser.parseSearchResult
        );
    }

    public async searchPlaylists(query: string): Promise<PlaylistDetailed[]> {
        const searchData = await this.constructRequest("search", {
            query,
            params: "Eg-KAQwIABAAGAAgACgBMABqChAEEAMQCRAFEAo%3D",
        });

        return traverseList(searchData, "musicResponsiveListItemRenderer").map(
            PlaylistParser.parseSearchResult
        );
    }

    public async getSong(videoId: string): Promise<SongFull> {
        if (!videoId.match(/^[a-zA-Z0-9-_]{11}$/))
            throw new Error("Invalid videoId");
        const data = await this.constructRequest("player", { videoId });

        const song = SongParser.parse(data);
        if (song.videoId !== videoId) throw new Error("Invalid videoId");
        return song;
    }

    async getUpNexts(videoId: string): Promise<UpNextsDetails[]> {
        if (!videoId.match(/^[a-zA-Z0-9-_]{11}$/))
            throw new Error("Invalid videoId");

        const data = await this.constructRequest("next", {
            videoId,
            playlistId: `RDAMVM${videoId}`,
            isAudioOnly: true,
        });

        const tabs =
            data?.contents?.singleColumnMusicWatchNextResultsRenderer
                ?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs[0]
                ?.tabRenderer?.content?.musicQueueRenderer?.content
                ?.playlistPanelRenderer?.contents;

        if (!tabs) throw new Error("Invalid response structure");

        return tabs.slice(1).map((item: any) => {
            const { videoId, title, shortBylineText, lengthText, thumbnail } =
                item.playlistPanelVideoRenderer;
            return {
                type: "SONG",
                videoId,
                title: title?.runs[0]?.text || "Unknown",
                artists: shortBylineText?.runs[0]?.text || "Unknown",
                duration: lengthText?.runs[0]?.text || "Unknown",
                thumbnail: thumbnail?.thumbnails.at(-1)?.url || "Unknown",
            };
        });
    }

    public async getVideo(videoId: string): Promise<VideoFull> {
        if (!videoId.match(/^[a-zA-Z0-9-_]{11}$/))
            throw new Error("Invalid videoId");
        const data = await this.constructRequest("player", { videoId });

        const video = VideoParser.parse(data);
        if (video.videoId !== videoId) throw new Error("Invalid videoId");
        return video;
    }

    public async getLyrics(videoId: string) {
        if (!videoId.match(/^[a-zA-Z0-9-_]{11}$/))
            throw new Error("Invalid videoId");
        const data = await this.constructRequest("next", { videoId });
        const browseId = traverse(
            traverseList(data, "tabs", "tabRenderer")[1],
            "browseId"
        );

        const lyricsData = await this.constructRequest("browse", { browseId });
        const lyrics = traverseString(
            lyricsData,
            "description",
            "runs",
            "text"
        );
        console.log(lyrics, lyricsData);

        return lyrics
            ? lyrics
                  .replaceAll("\r", "")
                  .split("\n")
                  .filter((v) => !!v)
            : null;
    }

    public async getArtist(artistId: string): Promise<ArtistFull> {
        const data = await this.constructRequest("browse", {
            browseId: artistId,
        });

        return ArtistParser.parse(data, artistId);
    }

    public async getArtistSongs(artistId: string): Promise<SongDetailed[]> {
        const artistData = await this.constructRequest("browse", {
            browseId: artistId,
        });
        const browseToken = traverse(
            artistData,
            "musicShelfRenderer",
            "title",
            "browseId"
        );

        if (browseToken instanceof Array) return [];

        const songsData = await this.constructRequest("browse", {
            browseId: browseToken,
        });
        const continueToken = traverse(songsData, "continuation");
        const moreSongsData = await this.constructRequest(
            "browse",
            {},
            { continuation: continueToken }
        );

        return [
            ...traverseList(songsData, "musicResponsiveListItemRenderer"),
            ...traverseList(moreSongsData, "musicResponsiveListItemRenderer"),
        ].map((s) =>
            SongParser.parseArtistSong(s, {
                artistId,
                name: traverseString(artistData, "header", "title", "text"),
            })
        );
    }

    public async getArtistAlbums(artistId: string): Promise<AlbumDetailed[]> {
        const artistData = await this.constructRequest("browse", {
            browseId: artistId,
        });
        const artistAlbumsData = traverseList(
            artistData,
            "musicCarouselShelfRenderer"
        )[0];
        const browseBody = traverse(
            artistAlbumsData,
            "moreContentButton",
            "browseEndpoint"
        );

        const albumsData = await this.constructRequest("browse", browseBody);

        return traverseList(albumsData, "musicTwoRowItemRenderer").map((item) =>
            AlbumParser.parseArtistAlbum(item, {
                artistId,
                name: traverseString(albumsData, "header", "runs", "text"),
            })
        );
    }

    public async getAlbum(albumId: string): Promise<AlbumFull> {
        const data = await this.constructRequest("browse", {
            browseId: albumId,
        });

        return AlbumParser.parse(data, albumId);
    }

    public async getPlaylist(playlistId: string): Promise<PlaylistFull> {
        if (playlistId.startsWith("PL")) playlistId = "VL" + playlistId;
        const data = await this.constructRequest("browse", {
            browseId: playlistId,
        });

        return PlaylistParser.parse(data, playlistId);
    }

    public async getPlaylistVideos(
        playlistId: string
    ): Promise<VideoDetailed[]> {
        if (playlistId.startsWith("PL")) playlistId = "VL" + playlistId;
        const playlistData = await this.constructRequest("browse", {
            browseId: playlistId,
        });

        const songs = traverseList(
            playlistData,
            "musicPlaylistShelfRenderer",
            "musicResponsiveListItemRenderer"
        );
        let continuation = traverse(playlistData, "continuation");
        // Sometimes it returns array, dunno why
        if (continuation instanceof Array) {
            continuation = continuation[0];
        }

        while (!(continuation instanceof Array)) {
            const songsData = await this.constructRequest(
                "browse",
                {},
                { continuation }
            );
            songs.push(
                ...traverseList(songsData, "musicResponsiveListItemRenderer")
            );
            continuation = traverse(songsData, "continuation");
        }

        return songs
            .map(VideoParser.parsePlaylistVideo)
            .filter((video): video is VideoDetailed => video !== undefined);
    }

    public async getHomeSections(): Promise<HomeSection[]> {
        const data = await this.constructRequest("browse", {
            browseId: FE_MUSIC_HOME,
        });

        const sections = traverseList(data, "sectionListRenderer", "contents");
        let continuation = traverseString(data, "continuation");
        while (continuation) {
            const data = await this.constructRequest(
                "browse",
                {},
                { continuation }
            );
            sections.push(
                ...traverseList(data, "sectionListContinuation", "contents")
            );
            continuation = traverseString(data, "continuation");
        }

        return sections.map(Parser.parseHomeSection);
    }
}
