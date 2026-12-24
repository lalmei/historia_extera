/**
 * An incremental reader for one JSON object whose top-level values are read section by section.
 *
 * A world export is one object — `schemaVersion`, `meta`, `world`, then a dozen arrays that run
 * to hundreds of thousands of records. `response.json()` cannot start until every byte is in,
 * and then holds the bytes, the decoded text and the parsed graph all at once: 1.2 GB resident
 * for a 260 MB file. This reader holds the graph and one network chunk. It walks the bytes,
 * finds where each top-level value and each element of a top-level array ends, and hands the
 * complete stretches to the native `JSON.parse` — so the per-record work stays in the engine's
 * fast path and the hand-written part only has to count brackets.
 *
 * It scans bytes rather than characters. Every byte that matters to JSON's structure is ASCII,
 * and UTF-8 never uses an ASCII byte inside a multi-byte character, so a boundary found in the
 * bytes is a boundary in the text; decoding happens once per parsed stretch, never across one.
 *
 * Only the top level is understood. Below it the reader balances brackets and leaves validation
 * to `JSON.parse`, which sees every byte it keeps. A section named in `skip` is balanced the same
 * way and thrown away undecoded.
 */

const OPEN_BRACE = 0x7b;
const CLOSE_BRACE = 0x7d;
const OPEN_BRACKET = 0x5b;
const CLOSE_BRACKET = 0x5d;
const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const COMMA = 0x2c;
const COLON = 0x3a;

const IS_QUOTE = 1;
const IS_OPEN = 2;
const IS_CLOSE = 3;

/** What a byte means outside a string: nothing, a quote, an opening or a closing bracket. */
const OUTSIDE = new Uint8Array(256);
OUTSIDE[QUOTE] = IS_QUOTE;
OUTSIDE[OPEN_BRACE] = IS_OPEN;
OUTSIDE[OPEN_BRACKET] = IS_OPEN;
OUTSIDE[CLOSE_BRACE] = IS_CLOSE;
OUTSIDE[CLOSE_BRACKET] = IS_CLOSE;

/** Inside a string only the closing quote and the escape character matter. */
const IN_STRING = new Uint8Array(256);
IN_STRING[QUOTE] = 1;
IN_STRING[BACKSLASH] = 1;

/** A document the reader cannot make into an object, with where in the bytes it gave up. */
export class JsonSectionError extends Error {
  /** Byte offset into the (inflated) document at which the problem was found. */
  readonly offset: number;

  constructor(message: string, offset: number) {
    super(message);
    this.name = 'JsonSectionError';
    this.offset = offset;
  }
}

export interface JsonSectionOptions {
  /** Top-level keys whose values are scanned past and never decoded, parsed or kept. */
  skip?: Iterable<string>;
  /**
   * Called once per top-level value as soon as it is complete — an array at its closing
   * bracket. Throwing from here abandons the read, which is how a caller refuses a file on its
   * first few bytes rather than its last.
   */
  onSection?: (key: string, value: unknown) => void;
}

const Mode = {
  /** Before the root `{`. */
  Start: 0,
  /** After the root `{`: a key or `}`. */
  FirstKey: 1,
  /** After a `,` at the root: a key. */
  Key: 2,
  /** Inside a root key's quotes. */
  KeyText: 3,
  /** After a root key: the `:`. */
  Colon: 4,
  /** After the `:`: the start of a value. */
  Value: 5,
  /** Inside a root value that is not a streamed array. */
  InValue: 6,
  /** After a streamed array's `[`: an element or `]`. */
  FirstElement: 7,
  /** After a `,` inside a streamed array: an element. */
  Element: 8,
  /** Inside one element of a streamed array. */
  InElement: 9,
  /** After an element: `,` or `]`. */
  AfterElement: 10,
  /** After a root value: `,` or `}`. */
  AfterValue: 11,
  /** After the root `}`: whitespace only. */
  Done: 12,
} as const;
type Mode = (typeof Mode)[keyof typeof Mode];

const Shape = {
  /** An object or array: ends at the bracket that closes its first one. */
  Nested: 0,
  /** A string: ends at its closing quote. */
  Text: 1,
  /** A number, `true`, `false` or `null`: ends before the next delimiter. */
  Bare: 2,
} as const;
type Shape = (typeof Shape)[keyof typeof Shape];

export class JsonSectionReader {
  private readonly skip: ReadonlySet<string>;
  private readonly onSection?: (key: string, value: unknown) => void;
  private readonly decoder = new TextDecoder();
  private readonly root: Record<string, unknown> = {};

  private mode: Mode = Mode.Start;
  /** Absolute offset of byte 0 of the chunk being read. */
  private base = 0;
  /** A UTF-8 byte-order mark, if the document opens with one, is skipped; this counts how much of it has been seen. */
  private bomSeen = 0;

  private key = '';
  private keyBytes: number[] = [];
  private keyEscape = false;
  /** Whether the current root value (or array) is being kept. */
  private keeping = true;
  /** The array the current section's elements are appended to, when it is streamed. */
  private target: unknown[] | null = null;

  // The value being scanned: which kind, and where its scanner is.
  private shape: Shape = Shape.Nested;
  private depth = 0;
  private inString = false;
  private escape = false;

  // Bytes to hand to JSON.parse. `pending` is what earlier chunks contributed; in the current
  // chunk the kept stretch is [segmentStart, lastEnd), plus an open value from openStart.
  private pending: Uint8Array[] = [];
  private pendingBytes = 0;
  private segmentStart = -1;
  private openStart = -1;
  private lastEnd = -1;
  /** Absolute offset at which the kept stretch begins, for error messages. */
  private segmentOffset = 0;

  constructor(options: JsonSectionOptions = {}) {
    this.skip = new Set(options.skip ?? []);
    this.onSection = options.onSection;
  }

  /** The top-level key last opened. */
  get section(): string {
    return this.key;
  }

  /** Bytes consumed so far. */
  get bytesRead(): number {
    return this.base;
  }

  push(chunk: Uint8Array): void {
    const n = chunk.length;
    let i = 0;

    this.segmentStart = this.pending.length > 0 ? 0 : -1;
    this.openStart = -1;
    this.lastEnd = -1;

    while (i < n) {
      switch (this.mode) {
        case Mode.InValue:
        case Mode.InElement: {
          const end = this.scanValue(chunk, i);
          if (end < 0) {
            i = n;
            break;
          }
          i = end;
          if (this.mode === Mode.InElement) {
            this.lastEnd = end;
            this.openStart = -1;
            this.mode = Mode.AfterElement;
          } else {
            this.finishValue(chunk, end);
            this.mode = Mode.AfterValue;
          }
          break;
        }

        case Mode.KeyText: {
          const c = chunk[i++];
          if (this.keyEscape) {
            this.keyEscape = false;
            this.keyBytes.push(c);
          } else if (c === BACKSLASH) {
            this.keyEscape = true;
            this.keyBytes.push(c);
          } else if (c === QUOTE) {
            this.key = this.decodeKey(i - 1);
            this.mode = Mode.Colon;
          } else {
            this.keyBytes.push(c);
          }
          break;
        }

        default: {
          const c = chunk[i];
          if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09) {
            i++;
            break;
          }
          i = this.structural(chunk, i, c);
        }
      }
    }

    this.endChunk(chunk);
    this.base += n;
  }

  /** The finished object. Throws if the document stopped before its root closed. */
  finish(): Record<string, unknown> {
    if (this.mode !== Mode.Done) {
      throw new JsonSectionError(
        this.base === 0
          ? 'the file is empty'
          : `the file ends early, after ${this.base.toLocaleString('en')} bytes — it was cut short or is still being written`,
        this.base,
      );
    }
    return this.root;
  }

  /** One structural byte outside any value. Returns the index to continue from. */
  private structural(chunk: Uint8Array, i: number, c: number): number {
    switch (this.mode) {
      case Mode.Start:
        if (this.base + i === this.bomSeen && c === [0xef, 0xbb, 0xbf][this.bomSeen]) {
          this.bomSeen++;
          return i + 1;
        }
        if (c !== OPEN_BRACE) throw this.unexpected(chunk, i, 'a JSON object');
        this.mode = Mode.FirstKey;
        return i + 1;

      case Mode.FirstKey:
        if (c === CLOSE_BRACE) {
          this.mode = Mode.Done;
          return i + 1;
        }
      // falls through: anything else must open a key
      case Mode.Key:
        if (c !== QUOTE) throw this.unexpected(chunk, i, 'a quoted key');
        this.keyBytes = [];
        this.keyEscape = false;
        this.mode = Mode.KeyText;
        return i + 1;

      case Mode.Colon:
        if (c !== COLON) throw this.unexpected(chunk, i, '":"');
        this.mode = Mode.Value;
        return i + 1;

      case Mode.Value:
        this.keeping = !this.skip.has(this.key);
        if (c === OPEN_BRACKET) {
          this.target = [];
          this.mode = Mode.FirstElement;
          return i + 1;
        }
        this.target = null;
        this.beginValue(i, c);
        this.mode = Mode.InValue;
        return i;

      case Mode.FirstElement:
        if (c === CLOSE_BRACKET) return this.closeArray(chunk, i);
      // falls through: anything else opens the first element
      case Mode.Element:
        if (c === CLOSE_BRACKET || c === COMMA) throw this.unexpected(chunk, i, 'an array element');
        this.beginValue(i, c);
        this.mode = Mode.InElement;
        return i;

      case Mode.AfterElement:
        if (c === COMMA) {
          this.mode = Mode.Element;
          return i + 1;
        }
        if (c === CLOSE_BRACKET) return this.closeArray(chunk, i);
        throw this.unexpected(chunk, i, '"," or "]"');

      case Mode.AfterValue:
        if (c === COMMA) {
          this.mode = Mode.Key;
          return i + 1;
        }
        if (c === CLOSE_BRACE) {
          this.mode = Mode.Done;
          return i + 1;
        }
        throw this.unexpected(chunk, i, '"," or "}"');

      case Mode.Done:
        throw this.unexpected(chunk, i, 'nothing after the closing "}"');

      default:
        throw new JsonSectionError('the reader lost its place', this.base + i);
    }
  }

  /** Starts scanning a value whose first byte is `chunk[i]`. */
  private beginValue(i: number, c: number): void {
    this.shape = c === OPEN_BRACE || c === OPEN_BRACKET ? Shape.Nested : c === QUOTE ? Shape.Text : Shape.Bare;
    this.depth = 0;
    this.inString = false;
    this.escape = false;
    if (!this.keeping) return;
    if (this.segmentStart < 0) {
      this.segmentStart = i;
      this.segmentOffset = this.base + i;
    }
    this.openStart = i;
  }

  /**
   * Scans the open value from `i`. Returns the index just past its last byte, or -1 if it
   * runs past the end of this chunk.
   */
  private scanValue(chunk: Uint8Array, i: number): number {
    const n = chunk.length;

    if (this.shape === Shape.Bare) {
      for (; i < n; i++) {
        const c = chunk[i];
        if (c === COMMA || c === CLOSE_BRACE || c === CLOSE_BRACKET || c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09) {
          return i;
        }
      }
      return -1;
    }

    let depth = this.depth;
    let inString = this.inString;
    let escape = this.escape;
    // A string value is a one-level "nesting" opened by its quote.
    const text = this.shape === Shape.Text;

    while (i < n) {
      if (escape) {
        escape = false;
        i++;
        continue;
      }

      if (inString) {
        // Most bytes in a string are ordinary; skip them with one table lookup each.
        while (i < n && IN_STRING[chunk[i]] === 0) i++;
        if (i === n) break;
        if (chunk[i++] === BACKSLASH) {
          escape = true;
          continue;
        }
        inString = false;
        if (text) {
          this.inString = false;
          this.escape = false;
          return i;
        }
        continue;
      }

      let kind = 0;
      while (i < n && (kind = OUTSIDE[chunk[i]]) === 0) i++;
      if (i === n) break;
      i++;
      if (kind === IS_QUOTE) inString = true;
      else if (kind === IS_OPEN) depth++;
      else if (--depth === 0) {
        this.depth = 0;
        this.inString = false;
        this.escape = false;
        return i;
      }
    }

    this.depth = depth;
    this.inString = inString;
    this.escape = escape;
    return -1;
  }

  /** A root value (not a streamed array) has ended just before `end`. */
  private finishValue(chunk: Uint8Array, end: number): void {
    if (!this.keeping) return;
    const bytes = this.take(chunk, end);
    const value = this.parse(bytes, false);
    this.store(value);
  }

  private closeArray(chunk: Uint8Array, i: number): number {
    this.flushElements(chunk);
    if (this.keeping) this.store(this.target);
    this.target = null;
    this.mode = Mode.AfterValue;
    return i + 1;
  }

  /** Parses the complete elements gathered so far and appends them to the open array. */
  private flushElements(chunk: Uint8Array): void {
    if (!this.keeping || this.lastEnd < 0) return;
    const bytes = this.take(chunk, this.lastEnd);
    const parsed = this.parse(bytes, true) as unknown[];
    const target = this.target!;
    for (let k = 0; k < parsed.length; k++) target.push(parsed[k]);
    this.lastEnd = -1;
  }

  /** Every kept byte from the start of the segment up to `end` in this chunk, then forgets them. */
  private take(chunk: Uint8Array, end: number): Uint8Array {
    const head = chunk.subarray(this.segmentStart < 0 ? 0 : this.segmentStart, end);
    let bytes: Uint8Array;
    if (this.pending.length === 0) {
      bytes = head;
    } else {
      bytes = new Uint8Array(this.pendingBytes + head.length);
      let offset = 0;
      for (const part of this.pending) {
        bytes.set(part, offset);
        offset += part.length;
      }
      bytes.set(head, offset);
      this.pending = [];
      this.pendingBytes = 0;
    }
    this.segmentStart = -1;
    return bytes;
  }

  /** At the end of a chunk: parse what is complete, and keep the bytes of what is not. */
  private endChunk(chunk: Uint8Array): void {
    if (!this.keeping) return;

    if (this.mode === Mode.InElement || this.mode === Mode.AfterElement || this.mode === Mode.Element || this.mode === Mode.FirstElement) {
      this.flushElements(chunk);
    }

    if (this.mode !== Mode.InElement && this.mode !== Mode.InValue) return;

    // The value is open. Its bytes in this chunk start where it did, or at 0 if it began earlier.
    const from = this.openStart >= 0 ? this.openStart : 0;
    if (this.openStart >= 0) this.segmentOffset = this.base + this.openStart;
    // `slice`, not `subarray`: the stream may reuse its buffer, and a view would pin the chunk.
    const part = chunk.slice(from);
    this.pending.push(part);
    this.pendingBytes += part.length;
  }

  private parse(bytes: Uint8Array, many: boolean): unknown {
    const text = this.decoder.decode(bytes);
    try {
      return JSON.parse(many ? `[${text}]` : text);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new JsonSectionError(
        `the "${this.key}" section is not valid JSON near byte ${this.segmentOffset.toLocaleString('en')} (${reason})`,
        this.segmentOffset,
      );
    }
  }

  private store(value: unknown): void {
    if (this.key === '__proto__') {
      Object.defineProperty(this.root, this.key, { value, enumerable: true, writable: true, configurable: true });
    } else {
      this.root[this.key] = value;
    }
    this.onSection?.(this.key, value);
  }

  private decodeKey(at: number): string {
    const raw = this.decoder.decode(new Uint8Array(this.keyBytes));
    try {
      return JSON.parse(`"${raw}"`) as string;
    } catch {
      throw new JsonSectionError(`a key near byte ${(this.base + at).toLocaleString('en')} is not a valid JSON string`, this.base + at);
    }
  }

  private unexpected(chunk: Uint8Array, i: number, wanted: string): JsonSectionError {
    const offset = this.base + i;
    const seen = this.decoder.decode(chunk.subarray(i, Math.min(chunk.length, i + 24))).replace(/\s+/g, ' ');
    const where = offset === 0 ? 'at its first byte' : `at byte ${offset.toLocaleString('en')}`;
    return new JsonSectionError(`expected ${wanted} ${where}, found "${seen}"`, offset);
  }
}

export interface JsonReadOptions extends JsonSectionOptions {
  /** Bytes past which the read is abandoned; see `onTooLarge`. */
  maxBytes?: number;
  /** Called after each chunk with the bytes read so far and the section they reached. */
  onProgress?: (bytesRead: number, section: string) => void;
  /** Builds the error thrown when `maxBytes` is passed. */
  onTooLarge?: (bytesRead: number) => Error;
}

/** Reads a stream through a `JsonSectionReader` and returns the object it held. */
export async function readJsonSections(
  stream: ReadableStream<Uint8Array>,
  options: JsonReadOptions = {},
): Promise<Record<string, unknown>> {
  const reader = stream.getReader();
  const sections = new JsonSectionReader(options);
  const maxBytes = options.maxBytes ?? Infinity;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      sections.push(value);
      options.onProgress?.(sections.bytesRead, sections.section);
      if (sections.bytesRead > maxBytes) {
        throw options.onTooLarge?.(sections.bytesRead) ??
          new JsonSectionError(`the document is larger than ${maxBytes} bytes`, sections.bytesRead);
      }
    }
    return sections.finish();
  } catch (error) {
    // Stop the download too: there is no use for the rest of a file that has already failed.
    await reader.cancel().catch(() => {});
    throw error;
  }
}
