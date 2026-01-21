import YouTube_Music from "../api";

const yt = new YouTube_Music();
await yt.init();

const home = await yt.getHomeSections();
console.log(home);
