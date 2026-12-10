/**
 *  Edirom Online
 *  Copyright (C) 2014 The Edirom Project
 *  http://www.edirom.de
 *
 *  Edirom Online is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  Edirom Online is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU General Public License for more details.
 *
 *  You should have received a copy of the GNU General Public License
 *  along with Edirom Online.  If not, see <http://www.gnu.org/licenses/>.
 */

/**
 * Parses CITATION.cff files and renders them as HTML for the About window.
 *
 * Every field is optional: a line is only rendered for a field that is present.
 * `abstract` and `message` are rendered as running text, all other fields as a
 * definition list: fields with a dedicated layout first, in a fixed order, then
 * all other fields as generic label/value pairs, in file order. All values are
 * HTML-escaped, and a value only becomes a link when it is an http(s) URL or a DOI.
 *
 * Requires js-yaml (global `jsyaml`), loaded from index.html.
 */
Ext.define('EdiromOnline.util.CffRenderer', {

    singleton: true,

    /**
     * Fields that are rendered with a dedicated layout, or deliberately not at all.
     * `cff-version` describes the file format, not the cited work.
     */
    handledFields: [
        'cff-version', 'title', 'abstract', 'message', 'preferred-citation', 'authors',
        'version', 'date-released', 'doi', 'url', 'identifiers', 'repository-code', 'commit',
        'license', 'references'
    ],

    /**
     * Fields whose values are persons or entities, rendered by name, see #renderPerson.
     */
    personFields: [
        'authors', 'contact', 'editors', 'editors-series', 'recipients', 'senders', 'translators',
        'publisher', 'institution', 'database-provider', 'conference', 'location'
    ],

    /**
     * Parses the text of a CITATION.cff file.
     *
     * The failsafe schema keeps every scalar a string, so values such as
     * `version: 1.0` or `date-released: 2021-08-11` are shown exactly as written.
     *
     * @param {String} text The file content
     * @return {Object} The parsed top-level mapping
     */
    parse: function(text) {
        var cff = jsyaml.load(text, { schema: jsyaml.FAILSAFE_SCHEMA });

        if (!cff || typeof cff !== 'object' || Ext.isArray(cff)) {
            throw new Error('CITATION.cff does not contain a YAML mapping');
        }

        return cff;
    },

    /**
     * Renders a parsed CITATION.cff as HTML.
     *
     * @param {Object} cff The parsed file, see #parse
     * @return {String} The HTML
     */
    render: function(cff) {
        var me = this;
        var rows = [];
        var title = me.text(cff.title);
        var repoUrl = me.isHttpUrl(cff['repository-code']) ? cff['repository-code'] : null;
        var githubRepo = me.getGithubRepo(repoUrl);
        var doi = me.getDoi(cff);
        var commit = me.text(cff.commit);
        var text = '';
        var html = '';

        // Running text: what it is, and how to use the metadata below
        if (me.text(cff.abstract)) {
            text += '<div class="cff-abstract">' + me.paragraphs(cff.abstract) + '</div>';
        }
        if (me.text(cff.message)) {
            text += '<div class="cff-message">' + me.paragraphs(cff.message) + '</div>';
        }

        // How to cite
        rows.push(me.row('Preferred citation', me.renderValue(cff['preferred-citation'])));

        // Who and when
        rows.push(me.row('Authors', me.renderValue(cff.authors, 'authors')));
        rows.push(me.row('Version', me.renderValue(cff.version)));
        rows.push(me.row('Date', me.renderValue(cff['date-released'])));

        // Where to find it
        rows.push(me.row('DOI', me.renderValue(doi, 'doi')));
        rows.push(me.row('URL', me.renderValue(cff.url)));
        Ext.Array.each(me.getOtherIdentifiers(cff, doi), function(identifier) {
            rows.push(me.row(me.label(identifier.type || 'identifier'), me.renderValue(identifier.value, identifier.type)
                + (me.text(identifier.description) ? ' (' + me.escape(identifier.description) + ')' : '')));
        });
        if (repoUrl) {
            rows.push(me.row(githubRepo ? 'GitHub' : 'Repository', me.link(repoUrl, repoUrl)));
        } else {
            rows.push(me.row('Repository', me.renderValue(cff['repository-code'])));
        }
        if (commit) {
            rows.push(me.row('Revision', githubRepo
                ? me.link(repoUrl.replace(/\/+$/, '') + '/tree/' + encodeURIComponent(commit), commit.substring(0, 7) + '...')
                : me.escape(commit)));
        }
        if (githubRepo) {
            rows.push(me.row('Contributors',
                '<a target="_blank" href="' + me.escape('https://github.com/' + githubRepo + '/graphs/contributors') + '"'
                + ' title="' + me.escape('See contributors to ' + (title || githubRepo) + ' GitHub project') + '">'
                + '<img height="50px" src="' + me.escape('https://contrib.rocks/image?repo=' + githubRepo + '&max=14&columns=7') + '"'
                + ' alt="' + me.escape('Avatars of contributors to ' + (title || githubRepo) + ' in GitHub') + '" />'
                + '</a>'));
        }

        // Terms of use
        rows.push(me.row(getLangString('view.window.about.AboutWindow_License'),
            me.escape(Ext.isArray(cff.license) ? cff.license.join(', ') : me.text(cff.license))));
        rows.push(me.row('References', me.renderReferences(cff.references)));

        // Everything else, in file order
        Ext.Object.each(cff, function(key, value) {
            if (Ext.Array.contains(me.handledFields, key)) return;
            rows.push(me.row(me.label(key), me.renderValue(value, key)));
        });

        rows = Ext.Array.filter(rows, function(row) { return row; });

        if (title) {
            html += '<h1>About ' + me.escape(title) + '</h1>';
        }
        if (rows.length > 0) {
            // laid out as a grid by the theme, see dl.cff in textView.scss
            text += '<dl class="cff">' + rows.join('') + '</dl>';
        }
        if (text) {
            html += '<section class="teidiv0 cff">' + text + '</section>';
        }

        return html;
    },

    /**
     * Renders multi-line text: blank lines separate paragraphs,
     * single line breaks become <br/>.
     */
    paragraphs: function(value) {
        var me = this;

        return Ext.Array.map(me.text(value).split(/\n[ \t]*\n\s*/), function(paragraph) {
            return '<p>' + me.escape(paragraph).replace(/\n/g, '<br/>') + '</p>';
        }).join('');
    },

    /**
     * Renders a CFF person or entity: name, linked to the ORCID when there is one.
     */
    renderPerson: function(person) {
        var me = this;

        if (!person || typeof person !== 'object') {
            return me.escape(person);
        }

        var name = me.text(person.name) || Ext.Array.filter([
            person['given-names'], person['name-particle'], person['family-names'], person['name-suffix']
        ], function(part) { return me.text(part); }).join(' ') || me.text(person.alias);

        if (!name) return '';

        return me.isHttpUrl(person.orcid) ? me.link(person.orcid, name) : me.escape(name);
    },

    /**
     * Renders any parsed YAML value, recursively: lists as lists, mappings as
     * nested definition lists, persons and entities by name (see #personFields),
     * DOIs and http(s) URLs as links.
     *
     * @param {Mixed} value The value
     * @param {String} [key] The key the value belongs to
     * @return {String} The HTML, or '' for an empty value
     */
    renderValue: function(value, key) {
        var me = this;
        var isPerson = Ext.Array.contains(me.personFields, key);

        if (value === null || value === undefined) return '';

        if (Ext.isArray(value)) {
            var items = Ext.Array.filter(Ext.Array.map(value, function(item) {
                return isPerson ? me.renderPerson(item) : me.renderValue(item);
            }), function(item) { return item; });

            if (items.length === 0) return '';
            return isPerson ? items.join('; ') : '<ul><li>' + items.join('</li><li>') + '</li></ul>';
        }

        if (typeof value === 'object') {
            if (isPerson) return me.renderPerson(value);

            var rows = [];
            Ext.Object.each(value, function(nestedKey, nested) {
                rows.push(me.row(me.label(nestedKey), me.renderValue(nested, nestedKey)));
            });
            rows = Ext.Array.filter(rows, function(row) { return row; });
            return rows.length > 0 ? '<dl>' + rows.join('') + '</dl>' : '';
        }

        var text = me.text(value);
        if (!text) return '';
        if (key === 'doi') {
            var doi = me.bareDoi(text);
            return me.link('https://doi.org/' + doi, doi);
        }
        return me.isHttpUrl(text) ? me.link(text, text) : me.escape(text);
    },

    /**
     * Renders `references` as a nested definition list: the title of each
     * reference as the label, its other fields on one line as the value.
     * `type` is left out; the licence links to `license-url` when there is one.
     */
    renderReferences: function(references) {
        var me = this;
        var shownFields = ['type', 'title', 'authors', 'license', 'license-url'];

        if (!Ext.isArray(references)) return me.renderValue(references);

        var rows = Ext.Array.map(references, function(reference) {
            if (!reference || typeof reference !== 'object' || Ext.isArray(reference)) {
                return me.row('Reference', me.renderValue(reference));
            }

            var license = Ext.isArray(reference.license) ? reference.license.join(', ') : me.text(reference.license);
            var licenseUrl = me.isHttpUrl(reference['license-url']) ? reference['license-url'].trim() : null;
            var parts = [me.renderValue(reference.authors, 'authors')];

            if (licenseUrl) {
                parts.push(me.link(licenseUrl, license || licenseUrl));
            } else {
                parts.push(me.escape(license), me.renderValue(reference['license-url']));
            }

            Ext.Object.each(reference, function(key, value) {
                if (Ext.Array.contains(shownFields, key)) return;
                var rendered = me.renderValue(value, key);
                if (rendered) parts.push(me.escape(me.label(key)) + ': ' + rendered);
            });

            parts = Ext.Array.filter(parts, function(part) { return part; });

            // a reference with nothing but a title is shown with a generic label
            if (parts.length === 0) return me.row('Reference', me.escape(me.text(reference.title)));
            return me.row(me.text(reference.title) || 'Reference', parts.join(' · '));
        });

        rows = Ext.Array.filter(rows, function(row) { return row; });
        return rows.length > 0 ? '<dl>' + rows.join('') + '</dl>' : '';
    },

    /**
     * Reduces a DOI given as a resolver URL to the bare DOI.
     */
    bareDoi: function(doi) {
        return doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    },

    /**
     * Returns the DOI, from the top-level `doi` field or the first identifier of type `doi`.
     * A DOI given as a resolver URL is reduced to the bare DOI.
     */
    getDoi: function(cff) {
        var me = this;
        var doi = me.text(cff.doi);

        if (!doi && Ext.isArray(cff.identifiers)) {
            Ext.Array.each(cff.identifiers, function(identifier) {
                if (identifier && identifier.type === 'doi' && me.text(identifier.value)) {
                    doi = me.text(identifier.value);
                    return false;
                }
            });
        }

        return doi ? me.bareDoi(doi) : null;
    },

    /**
     * Returns the identifiers that are not already shown as the DOI line.
     */
    getOtherIdentifiers: function(cff, doi) {
        var me = this;
        var doiShown = false;

        if (!Ext.isArray(cff.identifiers)) return [];

        return Ext.Array.filter(cff.identifiers, function(identifier) {
            if (!identifier || typeof identifier !== 'object') return false;
            if (!doiShown && doi && !me.text(cff.doi) && identifier.type === 'doi'
                    && me.bareDoi(me.text(identifier.value)) === doi) {
                doiShown = true;
                return false;
            }
            return !!me.text(identifier.value);
        });
    },

    /**
     * Returns `owner/name` for a github.com repository URL, otherwise null.
     */
    getGithubRepo: function(url) {
        var match = url && url.match(/^https?:\/\/(?:www\.)?github\.com\/([^\/\s?#]+\/[^\/\s?#]+?)(?:\.git)?\/?$/i);
        return match ? match[1] : null;
    },

    /**
     * Labels for keys and identifier types that are abbreviations.
     */
    labels: {
        'doi': 'DOI',
        'url': 'URL',
        'license-url': 'License URL',
        'swh': 'SWH'
    },

    /**
     * Turns a CFF key into a label, e.g. `repository-artifact` into `Repository artifact`.
     */
    label: function(key) {
        var text = String(key);
        if (this.labels.hasOwnProperty(text)) return this.labels[text];
        text = text.replace(/-/g, ' ');
        return text.charAt(0).toUpperCase() + text.slice(1);
    },

    /**
     * Renders one label/value pair of a definition list, or '' for an empty value.
     * A value that is itself a definition list is marked `nested`, so the theme
     * can start it on its own row below the label.
     */
    row: function(label, valueHtml) {
        if (!valueHtml) return '';
        var dd = valueHtml.indexOf('<dl') === 0 ? '<dd class="nested">' : '<dd>';
        return '<dt>' + this.escape(label) + '</dt>' + dd + valueHtml + '</dd>';
    },

    link: function(url, text) {
        return '<a target="_blank" href="' + this.escape(url) + '">' + this.escape(text) + '</a>';
    },

    isHttpUrl: function(value) {
        return typeof value === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(value.trim());
    },

    /**
     * Returns a trimmed string for a scalar value, or '' for anything else.
     */
    text: function(value) {
        return typeof value === 'string' ? value.trim() : '';
    },

    escape: function(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
});
