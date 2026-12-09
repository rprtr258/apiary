import {marked} from "marked";
import sanitizeHtml from "sanitize-html";
import {MDRequest, MDResponse} from "@/types.ts";
import txt from "./default.md?raw";
// pikchr       "github.com/jchenry/goldmark-pikchr"
// img64        "github.com/tenkoh/goldmark-img64"
// mathml       "github.com/wyatt915/goldmark-treeblood"
// emoji        "github.com/yuin/goldmark-emoji"
// highlighting "github.com/yuin/goldmark-highlighting/v2"
// mermaid      "go.abhg.dev/goldmark/mermaid"
// toc          "go.abhg.dev/goldmark/toc"

export const EmptyRequest: MDRequest = {data: txt};

export async function send(request: MDRequest): Promise<MDResponse> {
  const html = await marked.parse(request.data, {
    gfm: true,
    extensions: {
      childTokens: {},
      renderers: {
        // extension.Footnote,
        // emoji.Emoji,
        // extension.Typographer,
        // &mermaid.Extender{RenderMode: mermaid.RenderModeClient}, // TODO: not working
        // highlighting.NewHighlighting(highlighting.WithStyle("catppuccin-mocha")),
        // mathml.MathML(),
        // &toc.Extender{},
        // &pikchr.Extender{},
        // img64.Img64,
      },
    },
  });
  const sanitized = sanitizeHtml(html);
  return {data: sanitized};
}
