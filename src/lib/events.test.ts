// ഈ file: Event page-ലെ video cards (src/components/EventVideos.tsx) ഉപയോഗിക്കുന്ന video
// helpers (src/lib/events.ts) test ചെയ്യുന്നു.
//
// ഒരു event video രണ്ട് തരത്തിലാകാം:
//   "youtube": YouTube video. src = video-യുടെ 11 അക്ഷരമുള്ള id. Iframe-ൽ play ചെയ്യുന്നു.
//   "upload":  Admin-ൽ നിന്ന് Cloudinary-യിലേക്ക് upload ചെയ്തത്. Video player-ൽ play ചെയ്യുന്നു.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it } from "vitest";
import { videoPlayUrl, videoPoster, videoTitle, youtubeId, type EventVideo } from "./events";

const ID = "dQw4w9WgXcQ"; // ഒരു മാതൃകാ YouTube id (11 അക്ഷരം)

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 1: youtubeId(): ഏത് YouTube link-ൽ നിന്നും video id എടുക്കുന്നു
// Admin-ൽ ആളുകൾ പല രീതിയിലുള്ള links paste ചെയ്യും. എല്ലാറ്റിൽ നിന്നും ശരിയായ id
// കിട്ടണം. തെറ്റായ link ആണെങ്കിൽ null തരണം (crash ആകരുത്).
// ─────────────────────────────────────────────────────────────────────────────
describe("youtubeId", () => {
  it("reads the id from every common YouTube link", () => {
    expect(youtubeId(`https://www.youtube.com/watch?v=${ID}`)).toBe(ID); // സാധാരണ link
    expect(youtubeId(`https://youtu.be/${ID}`)).toBe(ID); // Share button-ലെ ചെറിയ link
    expect(youtubeId(`https://www.youtube.com/shorts/${ID}`)).toBe(ID); // Shorts
    expect(youtubeId(`https://www.youtube.com/embed/${ID}`)).toBe(ID); // Embed link
    expect(youtubeId(`https://m.youtube.com/watch?v=${ID}`)).toBe(ID); // Phone-ലെ link
    expect(youtubeId(`youtube.com/watch?v=${ID}`)).toBe(ID); // https ഇല്ലാതെ
  });

  it("accepts a bare id", () => {
    expect(youtubeId(ID)).toBe(ID);
    expect(youtubeId(`  ${ID}  `)).toBe(ID); // മുന്നിലും പിന്നിലും space
  });

  it("gives null for links that are not YouTube videos", () => {
    expect(youtubeId("https://vimeo.com/12345")).toBeNull();
    expect(youtubeId("https://www.youtube.com/@boatseafood")).toBeNull(); // channel, video അല്ല
    expect(youtubeId("not a link")).toBeNull();
    expect(youtubeId("")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 2: videoPlayUrl(), videoPoster(): play ചെയ്യാനും card-ൽ കാണിക്കാനുമുള്ള addresses
// YouTube → youtube-nocookie.com embed (privacy-friendly), poster i.ytimg.com-ൽ നിന്ന്.
// Upload  → Cloudinary-യുടെ MP4 (എല്ലാ browser-ലും play ആകും), poster ആദ്യ second-ലെ JPG.
// ─────────────────────────────────────────────────────────────────────────────
describe("video addresses", () => {
  const yt: EventVideo = { kind: "youtube", src: ID, title: "" };
  const upload: EventVideo = {
    kind: "upload",
    src: "https://res.cloudinary.com/demo/video/upload/v1/boat/events/kids.mov",
    title: "",
  };

  it("plays YouTube videos in the privacy-friendly embed", () => {
    expect(videoPlayUrl(yt)).toBe(`https://www.youtube-nocookie.com/embed/${ID}`);
    expect(videoPoster(yt)).toBe(`https://i.ytimg.com/vi/${ID}/hqdefault.jpg`);
  });

  it("plays uploads as an MP4 and shows a JPG still as the card's picture", () => {
    // .mov ആയി upload ചെയ്താലും .mp4 ആയി play ചെയ്യണം (iPhone videos .mov ആണ്)
    expect(videoPlayUrl(upload)).toBe("https://res.cloudinary.com/demo/video/upload/q_auto,c_limit,w_1280/v1/boat/events/kids.mp4");
    // Card-ലെ poster: video-യുടെ ആദ്യ second-ലെ ചിത്രം, JPG ആയി
    expect(videoPoster(upload)).toBe("https://res.cloudinary.com/demo/video/upload/so_1,q_auto,c_limit,w_1280/v1/boat/events/kids.jpg");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 3: videoTitle(): video-യുടെ പേര്
// Admin-ൽ title കൊടുത്തിട്ടുണ്ടെങ്കിൽ അത്. ഇല്ലെങ്കിൽ event-ന്റെ പേരും video നമ്പറും
// ചേർത്ത് ഒരു പേര് ഉണ്ടാക്കും. Card-ന്റെ "Play video: ..." label-ലും Google-നുള്ള
// video data-യിലും ഇതാണ് ഉപയോഗിക്കുന്നത്.
// ─────────────────────────────────────────────────────────────────────────────
describe("videoTitle", () => {
  const event = { title: "Caught a Smile with Catbo" };

  it("uses the title given in the admin", () => {
    expect(videoTitle(event, { kind: "youtube", src: ID, title: "Kids drawing" }, 0)).toBe("Kids drawing");
  });

  it("makes one from the event's name and the video's number when there is none", () => {
    // index 0 ആണ് ആദ്യത്തെ video, അതുകൊണ്ട് "video 1"
    expect(videoTitle(event, { kind: "youtube", src: ID, title: "" }, 0)).toBe("Caught a Smile with Catbo at Boat Seafood Dubai, video 1");
    expect(videoTitle(event, { kind: "youtube", src: ID, title: "" }, 2)).toBe("Caught a Smile with Catbo at Boat Seafood Dubai, video 3");
  });
});
