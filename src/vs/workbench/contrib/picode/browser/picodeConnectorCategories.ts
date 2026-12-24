/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../nls.js';

/**
 * The shelves of the Connectors page. The app list only carries a name and a description, so the
 * shelf of each app is kept here; an app missing from the table goes under Other.
 */
export type ConnectorCategory = 'productivity' | 'files' | 'communication' | 'developer' | 'analytics' | 'research' | 'design' | 'sales' | 'other';

/** In the order the page shows them. */
export const CONNECTOR_CATEGORIES: readonly ConnectorCategory[] = ['productivity', 'files', 'communication', 'developer', 'design', 'analytics', 'research', 'sales', 'other'];

const CATEGORY_OF: Record<string, ConnectorCategory> = {};
const shelf = (category: ConnectorCategory, names: string) => names.split(' ').forEach(name => CATEGORY_OF[name] = category);
shelf('productivity', 'jira-issues airtable asana basecamp calendly clickup coda fireflies google-calendar google-contacts google-tasks granola jotform linear monday notion surveymonkey todoist zapier');
shelf('files', 'box dropbox google-docs google-drive google-photos google-sheets google-slides onedrive');
shelf('communication', 'gmail google-chat intercom outlook resend slack');
shelf('developer', 'github-issues atlassian azure buildkite cloudflare cloudflare-docs cloudflare-observability deepwiki github gitlab globalping huggingface launchdarkly microsoft-learn neon netlify newrelic postman prisma railway semgrep sentry socket supabase svelte vercel');
shelf('design', 'canva cloudinary contentful figma gamma miro mux sanity webflow wix wordpress');
shelf('analytics', 'amplitude mixpanel posthog');
shelf('research', 'apify exa tavily');
shelf('sales', 'attio close hubspot paypal salesforce stripe');

export function categoryOf(name: string): ConnectorCategory {
	return CATEGORY_OF[name.toLowerCase()] ?? 'other';
}

export function categoryLabel(category: ConnectorCategory): string {
	switch (category) {
		case 'productivity': return localize('picode.connectors.catProductivity', "Productivity");
		case 'files': return localize('picode.connectors.catFiles', "Files and storage");
		case 'communication': return localize('picode.connectors.catCommunication', "Email and chat");
		case 'developer': return localize('picode.connectors.catDeveloper', "Developer tools");
		case 'design': return localize('picode.connectors.catDesign', "Design and content");
		case 'analytics': return localize('picode.connectors.catAnalytics', "Analytics");
		case 'research': return localize('picode.connectors.catResearch', "Web search");
		case 'sales': return localize('picode.connectors.catSales', "Sales and payments");
		case 'other': return localize('picode.connectors.catOther', "Other");
	}
}
