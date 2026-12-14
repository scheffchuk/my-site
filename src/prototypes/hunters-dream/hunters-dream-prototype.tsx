"use client";
import dynamic from "next/dynamic";
const Dream = dynamic(() => import("./dream"), { ssr: false });
export default function HuntersDreamPrototype() {
  return <Dream />;
}
