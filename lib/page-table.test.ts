import { expect, it } from "vitest";
import { tableText } from "./page";

it("separates cells, rows and line breaks, ignoring style and script contents", () => {
  const html = '<table>\n <TR><th>A</th> <td>B<BR />C</td></TR>\n' +
    '<tr><td><style>body { color: red }</style>D</td><td title=">">' +
    '<script>if (a < b) write("<tr>");</script>E</td></tr></table>';
  expect(tableText(html).trim()).toBe("A B\nC\nD E");
});

it("starts a new row when optional cell and row end tags are omitted", () => {
  expect(tableText("<table><tr><td>A<td>B<tr><td>C<td>D</table>").trim()).toBe("A B\nC D");
});

it("decodes common and numeric entities once without interpreting the result as HTML", () => {
  const text = "&amp; &lt;br&gt; &quot; &#39; a&nbsp;b &#65; &#x1F600; &amp;lt; &unknown;";
  expect(tableText(text)).toBe('& <br> " \' a\u00a0b A 😀 &lt; &unknown;');
});

it.each([
  { name: "100,000 nested tags", html: "<b>".repeat(100_000) + "text" + "</b>".repeat(100_000), expected: "text" },
  { name: "100,000 less-than signs", html: "<".repeat(100_000), expected: "<".repeat(100_000) },
  { name: "an unclosed tag", html: 'text<td title="' + ">".repeat(100_000), expected: "text" },
  {
    name: "invalid numeric entities",
    html: "&#0; &#xD800; &#1114112; &#" + "9".repeat(100_000) + "; &#-1; &#xZZ; &#;",
    expected: "\uFFFD \uFFFD \uFFFD \uFFFD &#-1; &#xZZ; &#;",
  },
])("handles $name in under half a second", ({ html, expected }) => {
  const start = performance.now();
  const result = tableText(html);
  expect(performance.now() - start).toBeLessThan(500);
  expect(result).toBe(expected);
});
