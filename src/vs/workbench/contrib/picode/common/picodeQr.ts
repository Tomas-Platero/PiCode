/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * A small QR code encoder for the pairing link: byte mode, error correction level M, versions 1
 * to 10 (up to 213 bytes). Pure code with no dependencies, so the pairing window can draw the code
 * itself without a package and without a network. Checked against the `qrcode` package module by
 * module in `test/common/picodeQr.test.ts`.
 */

export interface QrCode {
	readonly size: number;
	readonly version: number;
	readonly mask: number;
	/** `modules[row][column]`, `true` for a dark module. */
	readonly modules: readonly (readonly boolean[])[];
}

interface VersionInfo {
	readonly ecPerBlock: number;
	/** `[blocks, data codewords per block]` groups. */
	readonly groups: readonly (readonly [number, number])[];
	readonly alignment: readonly number[];
}

// Level M, versions 1 to 10 (ISO/IEC 18004 tables 9 and E.1).
const VERSIONS: readonly VersionInfo[] = [
	{ ecPerBlock: 10, groups: [[1, 16]], alignment: [] },
	{ ecPerBlock: 16, groups: [[1, 28]], alignment: [6, 18] },
	{ ecPerBlock: 26, groups: [[1, 44]], alignment: [6, 22] },
	{ ecPerBlock: 18, groups: [[2, 32]], alignment: [6, 26] },
	{ ecPerBlock: 24, groups: [[2, 43]], alignment: [6, 30] },
	{ ecPerBlock: 16, groups: [[4, 27]], alignment: [6, 34] },
	{ ecPerBlock: 18, groups: [[4, 31]], alignment: [6, 22, 38] },
	{ ecPerBlock: 22, groups: [[2, 38], [2, 39]], alignment: [6, 24, 42] },
	{ ecPerBlock: 22, groups: [[3, 36], [2, 37]], alignment: [6, 26, 46] },
	{ ecPerBlock: 26, groups: [[4, 43], [1, 44]], alignment: [6, 28, 50] },
];

const dataCodewords = (v: VersionInfo) => v.groups.reduce((sum, [blocks, size]) => sum + blocks * size, 0);

/** How many bytes fit at the largest supported version. */
export const QR_MAX_BYTES = dataCodewords(VERSIONS[9]) - 3;

// GF(256) with the QR polynomial 0x11D.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
	EXP[i] = x;
	LOG[x] = i;
	x <<= 1;
	if (x & 0x100) {
		x ^= 0x11d;
	}
}
for (let i = 255; i < 512; i++) {
	EXP[i] = EXP[i - 255];
}

function reedSolomon(data: readonly number[], ecLength: number): number[] {
	let generator = [1];
	for (let i = 0; i < ecLength; i++) {
		const next = new Array<number>(generator.length + 1).fill(0);
		for (let j = 0; j < generator.length; j++) {
			next[j] ^= generator[j];
			next[j + 1] ^= generator[j] === 0 ? 0 : EXP[LOG[generator[j]] + i];
		}
		generator = next;
	}
	const remainder = new Array<number>(ecLength).fill(0);
	for (const byte of data) {
		const factor = byte ^ remainder.shift()!;
		remainder.push(0);
		if (factor !== 0) {
			for (let i = 0; i < ecLength; i++) {
				// The generator is monic, so its leading 1 is dropped.
				remainder[i] ^= generator[i + 1] === 0 ? 0 : EXP[LOG[generator[i + 1]] + LOG[factor]];
			}
		}
	}
	return remainder;
}

function codewordsFor(bytes: Uint8Array, versionIndex: number): number[] {
	const info = VERSIONS[versionIndex];
	const capacity = dataCodewords(info);
	const bits: number[] = [];
	const push = (value: number, length: number) => {
		for (let i = length - 1; i >= 0; i--) {
			bits.push((value >>> i) & 1);
		}
	};
	push(0b0100, 4);
	push(bytes.length, versionIndex >= 9 ? 16 : 8);
	for (const byte of bytes) {
		push(byte, 8);
	}
	push(0, Math.min(4, capacity * 8 - bits.length));
	while (bits.length % 8 !== 0) {
		bits.push(0);
	}
	const data: number[] = [];
	for (let i = 0; i < bits.length; i += 8) {
		data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
	}
	for (let pad = 0; data.length < capacity; pad++) {
		data.push(pad % 2 === 0 ? 0xec : 0x11);
	}

	const blocks: { data: number[]; ec: number[] }[] = [];
	let offset = 0;
	for (const [count, size] of info.groups) {
		for (let i = 0; i < count; i++) {
			const slice = data.slice(offset, offset + size);
			offset += size;
			blocks.push({ data: slice, ec: reedSolomon(slice, info.ecPerBlock) });
		}
	}
	const result: number[] = [];
	const longest = Math.max(...blocks.map(b => b.data.length));
	for (let i = 0; i < longest; i++) {
		for (const block of blocks) {
			if (i < block.data.length) {
				result.push(block.data[i]);
			}
		}
	}
	for (let i = 0; i < info.ecPerBlock; i++) {
		for (const block of blocks) {
			result.push(block.ec[i]);
		}
	}
	return result;
}

function bch(value: number, generator: number, generatorBits: number): number {
	let remainder = value << (generatorBits - 1);
	const top = (n: number) => 31 - Math.clz32(n);
	while (remainder !== 0 && top(remainder) >= generatorBits - 1) {
		remainder ^= generator << (top(remainder) - (generatorBits - 1));
	}
	return remainder;
}

/** The 15 format bits for level M and this mask. */
function formatBits(mask: number): number {
	const data = (0b00 << 3) | mask;
	return (((data << 10) | bch(data, 0x537, 11)) ^ 0x5412);
}

function versionBits(version: number): number {
	return (version << 12) | bch(version, 0x1f25, 13);
}

const MASKS: readonly ((row: number, col: number) => boolean)[] = [
	(r, c) => (r + c) % 2 === 0,
	(r) => r % 2 === 0,
	(_r, c) => c % 3 === 0,
	(r, c) => (r + c) % 3 === 0,
	(r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
	(r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
	(r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
	(r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function penalty(m: readonly (readonly boolean[])[]): number {
	const n = m.length;
	let score = 0;
	const runs = (line: readonly boolean[]) => {
		let run = 1;
		for (let i = 1; i <= line.length; i++) {
			if (i < line.length && line[i] === line[i - 1]) {
				run++;
			} else {
				if (run >= 5) {
					score += 3 + (run - 5);
				}
				run = 1;
			}
		}
	};
	for (let i = 0; i < n; i++) {
		runs(m[i]);
		runs(m.map(row => row[i]));
	}
	for (let r = 0; r < n - 1; r++) {
		for (let c = 0; c < n - 1; c++) {
			if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) {
				score += 3;
			}
		}
	}
	const finder = [true, false, true, true, true, false, true];
	const matches = (line: readonly boolean[], at: number) => finder.every((v, k) => line[at + k] === v);
	const light = (line: readonly boolean[], from: number) => from >= 0 && from + 4 <= line.length && line.slice(from, from + 4).every(v => !v);
	for (let i = 0; i < n; i++) {
		const column = m.map(row => row[i]);
		for (const line of [m[i], column]) {
			for (let at = 0; at + 7 <= n; at++) {
				if (matches(line, at) && (light(line, at - 4) || light(line, at + 7))) {
					score += 40;
				}
			}
		}
	}
	let dark = 0;
	for (const row of m) {
		for (const cell of row) {
			if (cell) {
				dark++;
			}
		}
	}
	// Steps of 5% away from half dark, counted the way the reference encoder does.
	score += Math.abs(Math.ceil((dark * 100) / (n * n) / 5) - 10) * 10;
	return score;
}

/**
 * Encode text as a QR code. Throws when it does not fit; the pairing link always does.
 * `forceMask` exists for the comparison test.
 */
export function encodeQr(text: string, forceMask?: number): QrCode {
	const bytes = new TextEncoder().encode(text);
	const versionIndex = VERSIONS.findIndex((info, i) => bytes.length <= dataCodewords(info) - (i >= 9 ? 3 : 2));
	if (versionIndex < 0) {
		throw new Error('The text is too long for a QR code.');
	}
	const version = versionIndex + 1;
	const info = VERSIONS[versionIndex];
	const size = 17 + 4 * version;
	const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
	const reserved = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
	const set = (r: number, c: number, dark: boolean) => {
		if (r >= 0 && r < size && c >= 0 && c < size) {
			modules[r][c] = dark;
			reserved[r][c] = true;
		}
	};

	const finderAt = (top: number, left: number) => {
		for (let r = -1; r <= 7; r++) {
			for (let c = -1; c <= 7; c++) {
				const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
				const dark = inside && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
				set(top + r, left + c, dark);
			}
		}
	};
	finderAt(0, 0);
	finderAt(0, size - 7);
	finderAt(size - 7, 0);
	for (let i = 8; i < size - 8; i++) {
		set(6, i, i % 2 === 0);
		set(i, 6, i % 2 === 0);
	}
	for (const r of info.alignment) {
		for (const c of info.alignment) {
			if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) {
				continue;
			}
			for (let dr = -2; dr <= 2; dr++) {
				for (let dc = -2; dc <= 2; dc++) {
					set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
				}
			}
		}
	}
	// Format areas (written per mask below) and the always-dark module.
	for (let i = 0; i < 9; i++) {
		reserved[8][i] = true;
		reserved[i][8] = true;
	}
	for (let i = 0; i < 8; i++) {
		reserved[8][size - 1 - i] = true;
		reserved[size - 1 - i][8] = true;
	}
	set(size - 8, 8, true);
	if (version >= 7) {
		const bits = versionBits(version);
		for (let i = 0; i < 18; i++) {
			const dark = ((bits >>> i) & 1) === 1;
			set(Math.floor(i / 3), size - 11 + (i % 3), dark);
			set(size - 11 + (i % 3), Math.floor(i / 3), dark);
		}
	}

	// Data, upward and downward in pairs of columns from the right, skipping the timing column.
	const codewords = codewordsFor(bytes, versionIndex);
	const dataBits: boolean[] = [];
	for (const word of codewords) {
		for (let i = 7; i >= 0; i--) {
			dataBits.push(((word >>> i) & 1) === 1);
		}
	}
	const placed = modules.map(row => row.slice());
	let index = 0;
	for (let right = size - 1, upward = true; right >= 1; right -= 2, upward = !upward) {
		if (right === 6) {
			right = 5;
		}
		for (let step = 0; step < size; step++) {
			const r = upward ? size - 1 - step : step;
			for (const c of [right, right - 1]) {
				if (!reserved[r][c]) {
					placed[r][c] = index < dataBits.length ? dataBits[index] : false;
					index++;
				}
			}
		}
	}

	const build = (mask: number): boolean[][] => {
		const result = placed.map((row, r) => row.map((dark, c) => (reserved[r][c] ? dark : dark !== MASKS[mask](r, c))));
		const bits = formatBits(mask);
		for (let i = 0; i < 15; i++) {
			const dark = ((bits >>> i) & 1) === 1;
			// Around the top-left finder.
			if (i < 6) {
				result[i][8] = dark;
			} else if (i < 8) {
				result[i + 1][8] = dark;
			} else if (i === 8) {
				result[8][7] = dark;
			} else {
				result[8][14 - i] = dark;
			}
			// Split between the other two finders.
			if (i < 8) {
				result[8][size - 1 - i] = dark;
			} else {
				result[size - 15 + i][8] = dark;
			}
		}
		return result;
	};

	let best = forceMask ?? 0;
	let bestModules = build(best);
	if (forceMask === undefined) {
		let bestScore = penalty(bestModules);
		for (let mask = 1; mask < 8; mask++) {
			const candidate = build(mask);
			const score = penalty(candidate);
			if (score < bestScore) {
				best = mask;
				bestModules = candidate;
				bestScore = score;
			}
		}
	}
	return { size, version, mask: best, modules: bestModules };
}

/**
 * The code as one SVG path (a square per dark module, `fill-rule` non-zero) inside a square of
 * `size` units that includes the quiet zone, so it can be drawn at any size without a canvas.
 */
export function qrToSvg(qr: QrCode, quietZone = 4): { readonly path: string; readonly size: number } {
	let path = '';
	for (let r = 0; r < qr.size; r++) {
		for (let c = 0; c < qr.size; c++) {
			if (qr.modules[r][c]) {
				path += `M${c + quietZone} ${r + quietZone}h1v1h-1z`;
			}
		}
	}
	return { path, size: qr.size + 2 * quietZone };
}
