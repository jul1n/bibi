/*!
 * Minimal string-replace loader for the Bibi build (replaces the unmaintained
 * string-replace-webpack-plugin). Options: { replacements: [{ pattern: RegExp, replacement: string | function }] }
 */
'use strict';

module.exports = function (source) {
    const { replacements = [] } = this.getOptions();
    return replacements.reduce((src, { pattern, replacement }) => src.replace(pattern, replacement), source);
};
