// Site assets are served from Cloudinary (uploaded by scripts/upload-public-images.mjs with the
// same folders and file names they had in public/). cdn("/images/custom/x.webp") gives
// https://res.cloudinary.com/<cloud>/image/upload/images/custom/x.webp. To change one of these
// files, upload the new version to Cloudinary under the same name (or run that script again).
const CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'xmjctuc9'

export const CDN_BASE = `https://res.cloudinary.com/${CLOUD}/image/upload`

export const cdn = (path: string) => `${CDN_BASE}${path.startsWith('/') ? path : `/${path}`}`

// A photo on Cloudinary in the size (and format) the screen needs, for <img src srcSet sizes>: a phone
// gets a small file, a big screen a large one. Addresses that aren't ours are left unchanged
const PHOTO = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d|boat\/|images\/)/
export const photoSrc = (src: string, width: number) => src.replace(PHOTO, `$1f_auto,q_auto,c_limit,w_${width}/`)
export const photoSrcSet = (src: string) => (PHOTO.test(src) ? [480, 800, 1200, 1600].map((w) => `${photoSrc(src, w)} ${w}w`).join(', ') : undefined)

// Video and audio use Cloudinary's /video/upload/ path. q_auto re-encodes at a lower bitrate
// (hero.mp4: 3.6 MB original -> 1.6 MB) with no visible loss.
export const cdnVideo = (path: string) =>
  `https://res.cloudinary.com/${CLOUD}/video/upload/q_auto${path.startsWith('/') ? path : `/${path}`}`
