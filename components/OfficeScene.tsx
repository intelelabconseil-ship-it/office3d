"use client";

import { Canvas } from "@react-three/fiber";
import { useOffice } from "@/lib/store";
import { useAgents } from "@/lib/agentStore";
import { OVERVIEW } from "@/lib/agents";
import Room from "./office/Room";
import Furniture from "./office/Furniture";
import AgentStation from "./office/AgentStation";
import WallDashboard from "./office/WallDashboard";
import EntranceSignage from "./office/EntranceSignage";
import CameraRig from "./scene/CameraRig";
import WalkControls from "./scene/WalkControls";

export default function OfficeScene() {
  const viewMode = useOffice((s) => s.viewMode);
  const defs = useAgents((s) => s.defs);

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{
        fov: viewMode === "walk" ? 72 : 55,
        position: [0, 16.5, 23.5],
        near: 0.1,
        far: 260,
      }}
      onPointerMissed={() => {
        const s = useOffice.getState();
        if (s.selectedId && s.viewMode === "orbit") s.selectAgent(null);
      }}
    >
      <color attach="background" args={["#0b1224"]} />
      <fogExp2 attach="fog" args={["#0b1224", 0.016]} />

      <Room />
      <Furniture />
      <EntranceSignage />
      <WallDashboard />

      {defs.map((def, i) => (
        <AgentStation key={def.id} def={def} index={i} />
      ))}

      {viewMode === "orbit" ? <CameraRig /> : <WalkControls />}
    </Canvas>
  );
}
