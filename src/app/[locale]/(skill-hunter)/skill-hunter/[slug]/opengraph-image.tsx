import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { getPrototypeBySlug } from "@/lib/prototypes";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const huntersDream = getPrototypeBySlug("hunters-dream");
const title = huntersDream?.metadata.title ?? "Hunter’s Dream";
export const alt = title;

const tinos = readFile(
  join(process.cwd(), "src/prototypes/hunters-dream/Tinos-Regular.ttf"),
);

// The segment is shared by every prototype. Only Hunter's Dream gets a card
// image; an empty list leaves the other slugs on the summary card.
export async function generateImageMetadata({
  params,
}: {
  params: Promise<{ slug: string }> | { slug: string };
}) {
  const { slug } = await params;
  if (slug !== "hunters-dream") return [];
  return [{ id: "og", alt, size, contentType }];
}

export default async function HuntersDreamOpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#020203",
        color: "#b7b3ab",
        fontFamily: "Tinos",
        position: "relative",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 360,
          background:
            "linear-gradient(180deg, #242a32 0%, #0c0e12 58%, #020203 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 28,
          left: 792,
          width: 300,
          height: 300,
          borderRadius: 150,
          background:
            "radial-gradient(circle, rgba(213,219,227,0.3) 0%, rgba(213,219,227,0) 68%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 78,
          left: 868,
          width: 148,
          height: 148,
          borderRadius: 74,
          background:
            "radial-gradient(circle at 38% 36%, #f7f4ee 0%, #d7dde4 34%, #8e969f 68%, #4a515a 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 248,
          width: 720,
          height: 200,
          background:
            "radial-gradient(ellipse at center, rgba(196,158,72,0.42) 0%, rgba(196,158,72,0.1) 40%, rgba(196,158,72,0) 72%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 46,
          left: 72,
          width: 1056,
          height: 1,
          background:
            "linear-gradient(90deg, rgba(159,165,175,0) 0%, #9fa5af 16%, #d8dce3 50%, #9fa5af 84%, rgba(159,165,175,0) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 46,
          left: 72,
          width: 1056,
          height: 1,
          background:
            "linear-gradient(90deg, rgba(159,165,175,0) 0%, #9fa5af 16%, #d8dce3 50%, #9fa5af 84%, rgba(159,165,175,0) 100%)",
        }}
      />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          position: "relative",
        }}
      >
        <div
          style={{
            fontSize: 18,
            letterSpacing: 7,
            color: "#9fa5af",
            marginBottom: 18,
          }}
        >
          SKILL HUNTER
        </div>
        <div
          style={{
            fontSize: 92,
            lineHeight: 1,
            color: "#fff8e4",
            letterSpacing: 0.5,
          }}
        >
          {title}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            marginTop: 28,
            marginBottom: 22,
          }}
        >
          <div style={{ width: 148, height: 1, background: "#6a655c" }} />
          <div
            style={{
              width: 8,
              height: 8,
              margin: "0 16px",
              background: "#c49e48",
              transform: "rotate(45deg)",
            }}
          />
          <div style={{ width: 148, height: 1, background: "#6a655c" }} />
        </div>
        <div style={{ fontSize: 28, letterSpacing: 0.4, color: "#b7b3ab" }}>
          in the browser, 60fps
        </div>
      </div>
    </div>,
    {
      ...size,
      fonts: [{ name: "Tinos", data: await tinos, style: "normal" }],
    },
  );
}
