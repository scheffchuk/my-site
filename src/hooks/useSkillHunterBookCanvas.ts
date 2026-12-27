"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

export interface BookCanvasCommand {
  snapToView: (face: "front" | "spine" | "back") => void;
}

export interface BookCanvasMountCallbacks {
  setReady: (ready: boolean) => void;
  setFailed: (failed: boolean) => void;
  setIsDragging: (dragging: boolean) => void;
  onOpenRef: RefObject<(() => void) | undefined>;
  onViewChangeRef: RefObject<
    ((face: "front" | "spine" | "back") => void) | undefined
  >;
  onUnavailableRef: RefObject<(() => void) | undefined>;
  targetCommandRef: RefObject<BookCanvasCommand | null>;
}

export type BookCanvasMounter = (
  container: HTMLDivElement,
  canvas: HTMLCanvasElement,
  initialView: "front" | "spine" | "back",
  callbacks: BookCanvasMountCallbacks,
) => (() => void) | void;

export function useSkillHunterBookCanvas({
  view,
  viewNonce,
  onOpen,
  onViewChange,
  onUnavailable,
  mount,
}: {
  view: "front" | "spine" | "back";
  viewNonce: number;
  onOpen?: () => void;
  onViewChange?: (face: "front" | "spine" | "back") => void;
  onUnavailable?: () => void;
  mount: BookCanvasMounter;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const initialViewRef = useRef(view);
  const mountRef = useRef(mount);
  const onOpenRef = useRef(onOpen);
  const onViewChangeRef = useRef(onViewChange);
  const onUnavailableRef = useRef(onUnavailable);
  const targetCommandRef = useRef<BookCanvasCommand | null>(null);

  useEffect(() => {
    initialViewRef.current = view;
    mountRef.current = mount;
    onOpenRef.current = onOpen;
    onViewChangeRef.current = onViewChange;
    onUnavailableRef.current = onUnavailable;
  }, [view, mount, onOpen, onViewChange, onUnavailable]);

  useEffect(() => {
    targetCommandRef.current?.snapToView(view);
  }, [view, viewNonce]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    return mountRef.current(container, canvas, initialViewRef.current, {
      setReady,
      setFailed,
      setIsDragging,
      onOpenRef,
      onViewChangeRef,
      onUnavailableRef,
      targetCommandRef,
    });
  }, []);

  return {
    containerRef,
    canvasRef,
    ready,
    failed,
    isDragging,
  };
}
