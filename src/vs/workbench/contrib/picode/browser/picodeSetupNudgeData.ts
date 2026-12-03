/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What the chat still needs before it can answer: a provider first, then a model. */
export type NudgeState = 'needs-provider' | 'needs-model' | 'ready';

/**
 * @param providers providers pi has signed in or keyed.
 * @param models models the chat can offer (a provider already counts when its models are there).
 * @param modelChosen whether a default model is set (a model that is set counts even before it is listed).
 */
export function nudgeState(providers: number, models: number, modelChosen: boolean): NudgeState {
	if (providers === 0 && models === 0) {
		return 'needs-provider';
	}
	// The chat picks one of the models on its own, so a model only needs choosing when there is none.
	if (models === 0 && !modelChosen) {
		return 'needs-model';
	}
	return 'ready';
}
