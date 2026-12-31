import { inflateRawSync } from "node:zlib";
import CFB from "cfb";
import JSZip from "jszip";
import mammoth from "mammoth";

/** AI에게 보낼 과제물: PDF는 그대로, 한글·워드는 글자만 뽑아서 보냅니다. */
export type Paper = { kind: "pdf"; base64: string } | { kind: "text"; text: string };

/** 학생에게 그대로 보여 줄 수 있는 파일 오류 */
export class PaperError extends Error {}

const AS_PDF = "한글이나 워드에서 PDF로 저장한 뒤 다시 올려 주세요.";
const MAX_CHARS = 400_000;
const MAX_XML = 100 * 1024 * 1024;

/** 확장자가 아니라 파일 내용으로 형식을 판별합니다. */
export async function readPaper(buf: Buffer): Promise<Paper> {
  if (buf.subarray(0, 1024).includes("%PDF-")) return { kind: "pdf", base64: buf.toString("base64") };
  let text: string;
  try {
    if (buf.subarray(0, 2).toString("latin1") === "PK") text = await readZip(buf);
    else if (buf.readUInt32BE(0) === 0xd0cf11e0) text = readHwp(buf);
    else throw new PaperError("PDF, 한글(.hwp, .hwpx), 워드(.docx) 파일만 제출할 수 있습니다.");
  } catch (e) {
    if (e instanceof PaperError) throw e;
    console.error(e);
    throw new PaperError(`파일을 읽지 못했습니다. ${AS_PDF}`);
  }
  text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 50) throw new PaperError(`파일에서 글을 찾지 못했습니다. ${AS_PDF}`);
  if (text.length > MAX_CHARS) throw new PaperError("과제물이 너무 깁니다. 분량을 확인해 주세요.");
  return { kind: "text", text };
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&(apos|#39);/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");

async function readZip(buf: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  if (zip.file("word/document.xml")) {
    // 각주까지 포함하려고 HTML로 바꾼 뒤 글자만 남깁니다. 그림은 제외합니다.
    const { value } = await mammoth.convertToHtml(
      { buffer: buf },
      { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) }
    );
    return decode(
      value
        .replace(/<\/(td|th)>/g, "\t")
        .replace(/<\/(p|h\d|li|tr)>|<br\s*\/?>/g, "\n")
        .replace(/<[^>]+>/g, "")
    );
  }
  const sections = Object.keys(zip.files)
    .filter((n) => /^Contents\/section\d+\.xml$/i.test(n))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  if (!sections.length) throw new PaperError("PDF, 한글(.hwp, .hwpx), 워드(.docx) 파일만 제출할 수 있습니다.");
  if (/encryption-data/.test((await zip.file("META-INF/manifest.xml")?.async("string")) || "")) {
    throw new PaperError("암호가 걸린 한글 파일입니다. 암호를 풀고 다시 올려 주세요.");
  }
  let out = "";
  for (const name of sections) {
    const xml = await zip.file(name)!.async("string");
    if (xml.length > MAX_XML) throw new PaperError("과제물이 너무 깁니다. 분량을 확인해 주세요.");
    // <hp:t> 안의 글자만 모으고 문단이 끝날 때 줄을 바꿉니다.
    for (const m of xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>|<\/(?:\w+:)?p>/g)) {
      out +=
        m[1] === undefined
          ? "\n"
          : decode(
              m[1]
                .replace(/<(?:\w+:)?tab\b[^>]*>/g, "\t")
                .replace(/<(?:\w+:)?lineBreak\b[^>]*>/g, "\n")
                .replace(/<(?:\w+:)?(?:nbSpace|fwSpace)\b[^>]*>/g, " ")
                .replace(/<[^>]+>/g, "")
            );
    }
  }
  return out;
}

const PARA_TEXT = 67; // HWPTAG_PARA_TEXT
/** 한 글자 자리만 차지하는 제어 문자. 나머지 제어 문자는 8글자 자리를 차지합니다. */
const SINGLE = new Set([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31]);

function readHwp(buf: Buffer): string {
  const cfb = CFB.read(buf, { type: "buffer" });
  const header = CFB.find(cfb, "/FileHeader");
  if (!header) {
    if (CFB.find(cfb, "/WordDocument")) {
      throw new PaperError("예전 워드 형식(.doc)입니다. 워드에서 .docx나 PDF로 저장한 뒤 다시 올려 주세요.");
    }
    throw new PaperError(`파일을 읽지 못했습니다. ${AS_PDF}`);
  }
  const flags = Buffer.from(header.content as any).readUInt32LE(36);
  if (flags & 2) throw new PaperError("암호가 걸린 한글 파일입니다. 암호를 풀고 다시 올려 주세요.");
  if (flags & 4) throw new PaperError(`배포용 한글 문서는 읽을 수 없습니다. ${AS_PDF}`);

  let out = "";
  for (let i = 0; ; i++) {
    const sec = CFB.find(cfb, `/BodyText/Section${i}`);
    if (!sec) break;
    let data = Buffer.from(sec.content as any);
    if (flags & 1) data = Buffer.from(inflateRawSync(data, { maxOutputLength: MAX_XML }));
    for (let p = 0; p + 4 <= data.length; ) {
      const h = data.readUInt32LE(p);
      p += 4;
      let size = h >>> 20;
      if (size === 0xfff) {
        size = data.readUInt32LE(p);
        p += 4;
      }
      if ((h & 0x3ff) === PARA_TEXT) out += paraText(data.subarray(p, p + size)) + "\n";
      p += size;
    }
  }
  return out;
}

function paraText(b: Buffer): string {
  let s = "";
  for (let i = 0; i + 2 <= b.length; ) {
    const c = b.readUInt16LE(i);
    if (c >= 32) s += String.fromCharCode(c);
    else if (c === 9) s += "\t";
    else if (c === 10) s += "\n";
    else if (c === 24) s += "-";
    else if (c === 30 || c === 31) s += " ";
    i += c < 32 && !SINGLE.has(c) ? 16 : 2;
  }
  return s;
}
