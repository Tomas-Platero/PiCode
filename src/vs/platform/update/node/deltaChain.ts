/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { IDeltaStep, IUpdate } from '../common/update.js';

/**
 * The small packages that take `current` to this update, in the order they are applied: one for
 * someone on the previous release, several for someone who skipped versions. `undefined` when they
 * do not lead from one to the other, and then the full build is downloaded.
 */
export function deltaSteps(update: IUpdate, current: string | undefined): readonly IDeltaStep[] | undefined {
	const target = update.picodeVersion;
	if (!current || !target || current === target) {
		return undefined;
	}
	const listed = update.deltas ?? (update.delta ? [{ ...update.delta, to: target }] : []);
	const steps: IDeltaStep[] = [];
	let at = current;
	while (at !== target) {
		const next = listed.find(step => step.from === at && !steps.includes(step));
		if (!next || !next.url || !next.sha256hash || !next.to) {
			return undefined;
		}
		steps.push(next);
		at = next.to;
	}
	return steps;
}
