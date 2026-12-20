// The ways to suggest a change: three short forms on GitHub, where everyone can see them, and an email.
// The forms are in the public repository's .github/ISSUE_TEMPLATE; the names of the fields filled in here are the ids
// in those files. Nothing is sent from this site: each link opens GitHub or the reader's own mail program.
export const SUGGEST_EMAIL = 'investigations@neostrax.com';
const FORMS = 'https://github.com/Ne0straX/osint-framework-2/issues/new';

export interface Suggest { fact: string; link: string; tool: string; email: string }

/** The four links. With an entry's name (and the technique it sits under, for a tool) the forms open with it filled in. */
export function suggestLinks(entry = '', technique = entry, where = ''): Suggest {
  const form = (template: string, title: string, fields: Record<string, string>) => {
    const asked = Object.entries({ template, ...(entry ? { title: title + entry, ...fields } : {}) });
    return `${FORMS}?${asked.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
  };
  const about = [entry || where, entry ? where : ''].filter(Boolean).join(', ');
  return {
    fact: form('fix-a-fact.yml', 'Fact: ', { entry }),
    link: form('report-a-dead-link.yml', 'Dead link: ', { entry }),
    // the form's title is for the tool's own name, which only the reader knows
    tool: `${FORMS}?template=suggest-a-tool.yml${technique ? `&technique=${encodeURIComponent(technique)}` : ''}`,
    email: `mailto:${SUGGEST_EMAIL}?subject=${encodeURIComponent(`Suggested change: ${about || 'OSINT Framework 2.0'}`)}`,
  };
}
