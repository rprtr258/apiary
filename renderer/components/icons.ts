import {s} from "../lib/utils.ts";

const _props = (n: number) => ({
  xmlns: "http://www.w3.org/2000/svg" as const,
  "xmlns:xlink": "http://www.w3.org/1999/xlink" as const,
  viewBox: `0 0 ${n} ${n}`,
});

const props1024 = _props(1024);

const props24 = _props(24);

export const Eye = s("svg", props24,
  s("path", {
    d: "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5M12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5s5 2.24 5 5s-2.24 5-5 5m0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3s3-1.34 3-3s-1.34-3-3-3",
    fill: "currentColor",
  }),
);

export const EyeClosed = s("svg", props24,
  s("path", {
    d: "M12 17.5c-3.8 0-7.2-2.1-8.8-5.5H1c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5h-2.2c-1.6 3.4-5 5.5-8.8 5.5",
    fill: "currentColor",
  }),
);

export const KeyESC = s("svg", {width: "15", height: "15"},
  s("path", {
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "stroke-width": 1.2,
    d: "M13.6167 8.936c-.1065.3583-.6883.962-1.4875.962-.7993 0-1.653-.9165-1.653-2.1258v-.5678c0-1.2548.7896-2.1016 1.653-2.1016.8634 0 1.3601.4778 1.4875 1.0724M9 6c-.1352-.4735-.7506-.9219-1.46-.8972-.7092.0246-1.344.57-1.344 1.2166s.4198.8812 1.3445.9805C8.465 7.3992 8.968 7.9337 9 8.5c.032.5663-.454 1.398-1.4595 1.398C6.6593 9.898 6 9 5.963 8.4851m-1.4748.5368c-.2635.5941-.8099.876-1.5443.876s-1.7073-.6248-1.7073-2.204v-.4603c0-1.0416.721-2.131 1.7073-2.131.9864 0 1.6425 1.031 1.5443 2.2492h-2.956",
  }),
);

export const KeyEnter = s("svg", {width: "15", height: "15"},
  s("path", {
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "stroke-width": 1.2,
    d: "M12 3.53088v3c0 1-1 2-2 2H4M7 11.53088l-3-3 3-3",
  }),
);

export const KeyUp = s("svg", {width: "15", height: "15"},
  s("path", {
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "stroke-width": 1.2,
    d: "M7.5 11.5v-8M10.5 6.5l-3-3-3 3",
  }),
);

export const KeyDown = s("svg", {width: "15", height: "15"},
  s("path", {
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "stroke-width": 1.2,
    d: "M7.5 3.5v8M10.5 8.5l-3 3-3-3",
  }),
);

// Icon from Ant Design Icons by HeskeyBaozi - https://github.com/ant-design/ant-design-icons/blob/master/LICENSE
export const EditOutlined = s("svg", props1024,
  s("path", {
    d: "M257.7 752c2 0 4-.2 6-.5L431.9 722c2-.4 3.9-1.3 5.3-2.8l423.9-423.9a9.96 9.96 0 0 0 0-14.1L694.9 114.9c-1.9-1.9-4.4-2.9-7.1-2.9s-5.2 1-7.1 2.9L256.8 538.8c-1.5 1.5-2.4 3.3-2.8 5.3l-29.5 168.2a33.5 33.5 0 0 0 9.4 29.8c6.6 6.4 14.9 9.9 23.8 9.9m67.4-174.4L687.8 215l73.3 73.3l-362.7 362.6l-88.9 15.7zM880 836H144c-17.7 0-32 14.3-32 32v36c0 4.4 3.6 8 8 8h784c4.4 0 8-3.6 8-8v-36c0-17.7-14.3-32-32-32",
    fill: "currentColor",
  }),
);

// Icon from Ant Design Icons by HeskeyBaozi - https://github.com/ant-design/ant-design-icons/blob/master/LICENSE
export const DeleteOutlined = s("svg", props1024,
  s("path", {
    d: "M360 184h-8c4.4 0 8-3.6 8-8zh304v-8c0 4.4 3.6 8 8 8h-8v72h72v-80c0-35.3-28.7-64-64-64H352c-35.3 0-64 28.7-64 64v80h72zm504 72H160c-17.7 0-32 14.3-32 32v32c0 4.4 3.6 8 8 8h60.4l24.7 523c1.6 34.1 29.8 61 63.9 61h454c34.2 0 62.3-26.8 63.9-61l24.7-523H888c4.4 0 8-3.6 8-8v-32c0-17.7-14.3-32-32-32M731.3 840H292.7l-24.2-512h487z",
    fill: "currentColor",
  }),
);

// Icon from Ant Design Icons by HeskeyBaozi - https://github.com/ant-design/ant-design-icons/blob/master/LICENSE
export const CopySharp = s("svg", props1024,
  s("path", {
    d: "M832 64H296c-4.4 0-8 3.6-8 8v56c0 4.4 3.6 8 8 8h496v688c0 4.4 3.6 8 8 8h56c4.4 0 8-3.6 8-8V96c0-17.7-14.3-32-32-32M704 192H192c-17.7 0-32 14.3-32 32v530.7c0 8.5 3.4 16.6 9.4 22.6l173.3 173.3c2.2 2.2 4.7 4 7.4 5.5v1.9h4.2c3.5 1.3 7.2 2 11 2H704c17.7 0 32-14.3 32-32V224c0-17.7-14.3-32-32-32M350 856.2L263.9 770H350zM664 888H414V746c0-22.1-17.9-40-40-40H232V264h432z",
    fill: "currentColor",
  }),
);

// Icon from Ant Design Icons by HeskeyBaozi - https://github.com/ant-design/ant-design-icons/blob/master/LICENSE
export const ContentCopyFilled  = s("svg", props1024,
  s("path", {
    d: "M832 64H296c-4.4 0-8 3.6-8 8v56c0 4.4 3.6 8 8 8h496v688c0 4.4 3.6 8 8 8h56c4.4 0 8-3.6 8-8V96c0-17.7-14.3-32-32-32M704 192H192c-17.7 0-32 14.3-32 32v530.7c0 8.5 3.4 16.6 9.4 22.6l173.3 173.3c2.2 2.2 4.7 4 7.4 5.5v1.9h4.2c3.5 1.3 7.2 2 11 2H704c17.7 0 32-14.3 32-32V224c0-17.7-14.3-32-32-32M382 896h-.2L232 746.2v-.2h150z",
    fill: "currentColor",
  }),
);

export const ResultInfo = s("svg",
  {
    viewBox: "0 0 28 28",
    xmlns: "http://www.w3.org/2000/svg",
    style: {
      fill: "var(--accent)",
      fontSize: "80px",
    },
  },
  s("g", {stroke: "none", "stroke-width": 1, "fill-rule": "evenodd"},
    s("g", {"fill-rule": "nonzero"},
      s("path", {d: "M14,2 C20.6274,2 26,7.37258 26,14 C26,20.6274 20.6274,26 14,26 C7.37258,26 2,20.6274 2,14 C2,7.37258 7.37258,2 14,2 Z M14,11 C13.4477,11 13,11.4477 13,12 L13,12 L13,20 C13,20.5523 13.4477,21 14,21 C14.5523,21 15,20.5523 15,20 L15,20 L15,12 C15,11.4477 14.5523,11 14,11 Z M14,6.75 C13.3096,6.75 12.75,7.30964 12.75,8 C12.75,8.69036 13.3096,9.25 14,9.25 C14.6904,9.25 15.25,8.69036 15.25,8 C15.25,7.30964 14.6904,6.75 14,6.75 Z"}),
    ),
  ),
);

// Icon from Google Material Icons by Material Design Authors - https://github.com/material-icons/material-icons/blob/master/LICENSE
export const Refresh = s("svg", props24,
  s("path", {fill: "currentColor", d: "M17.65 6.35A7.96 7.96 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z"}),
);

// Icon from Material Design Icons by Pictogrammers - https://github.com/Templarian/MaterialDesign/blob/master/LICENSE
export const Cross = s("svg", props24,
  s("path", {fill: "currentColor", d: "M19 6.41L17.59 5L12 10.59L6.41 5L5 6.41L10.59 12L5 17.59L6.41 19L12 13.41L17.59 19L19 17.59L13.41 12z"}),
);

const paths = {
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0 M16 16l5 5",
  terminal: "M4 6l6 6-6 6M12 18h8",
  settings: "M10 2h4l1 3 2 1 3-.5 2 3.5-2 2v2l2 2-2 3.5-3-.5-2 1-1 3h-4l-1-3-2-1-3 .5L2 15l2-2v-2L2 9l2-3.5 3 .5 2-1zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  newFile: "M13 21H4V3h10l5 5v4M13 3v6h6M18 14v8M14 18h8",
  newFolder: "M11 20H2V5h8l2 3h10v5M18 14v8M14 18h8",
  collapse: "M3 16V3h13M8 8h13v13H8zM11 14.5h7",
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  left: "M15 6l-6 6 6 6",
  wrench: "M21 7a6 6 0 0 1-7.8 6L6 20.3a2.1 2.1 0 0 1-3-3L10.4 10A6 6 0 0 1 17 2.6l-4 4 4.3 4.4 3.7-4z",
  grid: "M3 4h18v16H3zM3 9h18M3 15h18M10 9v11",
  file: "M5 2h10l4 4v16H5zM14 2v5h5M9 12h6M9 16h6",
  check: "M4 12l5 5L20 6",
  plus: "M12 5v14M5 12h14",
  trash: "M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7",
  copy: "M9 9h12v12H9zM15 6V3H3v12h3",
  edit: "M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4",
  x: "M6 6l12 12M6 18 18 6",
  sidebar: "M3 4h18v16H3zM9 4v16",
  arrow: "M3 12h18m-6-6 6 6-6 6",
  play: "M6 4v16l14-8z",
  folder: "M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z M2 9h20",
  folderOpen: "M3 19 1.8 6q0-2 2-2H9l2.5 3H20v3M3 19h16l3-9H6z",
  refresh: "M21 4v6h-6M3 20v-6h6M21 10a9 9 0 0 0-17-2M3 14a9 9 0 0 0 17 2",
};

export function glyph(name: keyof typeof paths, size = 16): SVGSVGElement {
  return s("svg", {
    ..._props(24),
    width: String(size),
    height: String(size),
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.75,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  }, s("path", {d: paths[name]}));
}
