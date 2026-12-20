import React, { useState, useEffect, useRef } from 'react';
import { 
  Zap, Layers, Cpu, Plus, Sparkles, Check, Trash2, Sliders, Play, Pause, RotateCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, where, orderBy, limit, getDocs, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, isCloudUser, handleFirestoreError, OperationType } from '../lib/firebase';

interface Character {
  id: string;
  name: string;
  game: string;
  description: string;
  classType: string;
  accentColor: string;
  syncLevel: number;
  meshStyle: 'Volumetric' | 'Double Helix' | 'Solid Octagonal' | 'Dual Ring' | 'Magnetic Wave';
  stats: {
    security: number;
    syncRate: number;
    precision: number;
    power: number;
  };
  userId?: string;
  isCustom?: boolean;
}

const PRESET_CHARACTERS: Character[] = [
  {
    id: "p1",
    name: "Psylocke",
    game: "Marvel Rivals",
    description: "High-mobility psionic duelist capable of weaving ethereal blade strikes and frame-perfect phase steps.",
    classType: "Duelist",
    accentColor: "#d946ef", // Fuchsia
    syncLevel: 94,
    meshStyle: "Double Helix",
    stats: { security: 75, syncRate: 94, precision: 98, power: 88 }
  },
  {
    id: "p2",
    name: "Skalitz Paladin Henry",
    game: "Kingdom Come Deliverance",
    description: "Re-engineered cyber-knight armored in alloy plates with heavy defensive shield generators and magnetic parry blocks.",
    classType: "Vanguard",
    accentColor: "#f59e0b", // Amber
    syncLevel: 88,
    meshStyle: "Solid Octagonal",
    stats: { security: 95, syncRate: 88, precision: 72, power: 85 }
  },
  {
    id: "p3",
    name: "Void Pulse Specter",
    game: "Aetherium Core",
    description: "A shifting, multidimensional intelligence operating at extreme sub-frequencies. Excellent for neural logging.",
    classType: "Infiltrator",
    accentColor: "#22d3ee", // Cyan
    syncLevel: 97,
    meshStyle: "Volumetric",
    stats: { security: 80, syncRate: 97, precision: 95, power: 90 }
  },
  {
    id: "p4",
    name: "Formula Peak Pilot AI",
    game: "Forza Horizon",
    description: "Kinetic driver AI mapped with predictive speed vector tracking, automatic tire grip tuning, and optimal turn line logs.",
    classType: "Speedster",
    accentColor: "#10b981", // Emerald
    syncLevel: 91,
    meshStyle: "Dual Ring",
    stats: { security: 82, syncRate: 91, precision: 99, power: 76 }
  },
  {
    id: "p5",
    name: "Magneto",
    game: "Marvel Rivals",
    description: "Tactical controller bending heavy magnetic field barriers, projecting repulsive grids, and crushing anomalies with steel shards.",
    classType: "Controller",
    accentColor: "#ef4444", // Red
    syncLevel: 85,
    meshStyle: "Magnetic Wave",
    stats: { security: 90, syncRate: 85, precision: 84, power: 92 }
  }
];

export const CylinderCatalogue = ({ currentUserUid }: { currentUserUid: string }) => {
  const isLocalOrPublic = !currentUserUid || currentUserUid === 'public_guest' || currentUserUid.startsWith('sandbox_') || currentUserUid.startsWith('local_') || !isCloudUser(auth.currentUser);
  const [characters, setCharacters] = useState<Character[]>(PRESET_CHARACTERS);
  const [selectedChar, setSelectedChar] = useState<Character>(PRESET_CHARACTERS[0]);
  const [loading, setLoading] = useState(false);

  // Customizer Configuration States
  const [radius, setRadius] = useState<number>(75);
  const [height, setHeight] = useState<number>(140);
  const [horizSegments, setHorizSegments] = useState<number>(16);
  const [vertSegments, setVertSegments] = useState<number>(6);
  const [rotationSpeedY, setRotationSpeedY] = useState<number>(0.008);
  const [rotationSpeedX, setRotationSpeedX] = useState<number>(0.002);
  const [renderMode, setRenderMode] = useState<'points' | 'wireframe' | 'solid' | 'combined'>('combined');
  const [sweepRate, setSweepRate] = useState<number>(1.5);
  const [particleDensity, setParticleDensity] = useState<number>(25);
  const [audioReactive, setAudioReactive] = useState<boolean>(true);
  const [linkActive, setLinkActive] = useState<boolean>(false);
  const [linkedLog, setLinkedLog] = useState<string[]>(["Protocol idle. Standby."]);
  const [isAutoRotating, setIsAutoRotating] = useState<boolean>(true);

  // Form states for creating custom character
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGame, setNewGame] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newClass, setNewClass] = useState('Duelist');
  const [newColor, setNewColor] = useState('#d946ef');
  const [newStyle, setNewStyle] = useState<'Volumetric' | 'Double Helix' | 'Solid Octagonal' | 'Dual Ring' | 'Magnetic Wave'>('Volumetric');
  const [secStat, setSecStat] = useState(80);
  const [syncStat, setSyncStat] = useState(80);
  const [precStat, setPrecStat] = useState(80);
  const [powerStat, setPowerStat] = useState(80);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dimensions, setDimensions] = useState({ width: 560, height: 350 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) {
        setDimensions({
          width: Math.floor(width),
          height: Math.floor(height)
        });
      }
    });

    resizeObserver.observe(container);
    return () => {
      resizeObserver.disconnect();
    };
  }, []);
  
  // Real-time canvas rendering parameters controlled using refs to eliminate state latency
  const pitchRef = useRef<number>(0.4);
  const yawRef = useRef<number>(0.5);
  const draggingRef = useRef<boolean>(false);
  const lastMousePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const timeRef = useRef<number>(0);

  // Safely fetch database custom characters using standard React async cleanup logic
  useEffect(() => {
    let active = true;
    const fetchCustomCandidates = async () => {
      if (isLocalOrPublic) {
        await Promise.resolve();
        if (active) {
          setCharacters(PRESET_CHARACTERS);
          setLoading(false);
        }
        return;
      }

      try {
        setLoading(true);
        const qEntity = query(
          collection(db, 'metaEntities'),
          where('userId', '==', currentUserUid),
          where('type', '==', 'Character'),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
        const querySnapshot = await getDocs(qEntity);
        if (!active) return;
        
        const customList: Character[] = [];
        querySnapshot.forEach((docSnapshot) => {
          const d = docSnapshot.data();
          
          let color = "#22d3ee";
          let classT = d.meta || "Combatant";
          let style: 'Volumetric' | 'Double Helix' | 'Solid Octagonal' | 'Dual Ring' | 'Magnetic Wave' = "Volumetric";
          let stats = { security: 75, syncRate: 80, precision: 75, power: 75 };

          if (d.description) {
            const matchColor = d.description.match(/Color:(#\w+)/);
            const matchClass = d.description.match(/Class:([\w\-\s]+)/);
            const matchStyle = d.description.match(/Style:([\w\-\s]+)/);
            const matchStats = d.description.match(/Stats:S(\d+),Y(\d+),P(\d+),W(\d+)/);

            if (matchColor) color = matchColor[1];
            if (matchClass) classT = matchClass[1];
            if (matchStyle) {
              const parsedStyle = matchStyle[1].trim();
              if (['Volumetric', 'Double Helix', 'Solid Octagonal', 'Dual Ring', 'Magnetic Wave'].includes(parsedStyle)) {
                style = parsedStyle as 'Volumetric' | 'Double Helix' | 'Solid Octagonal' | 'Dual Ring' | 'Magnetic Wave';
              }
            }
            if (matchStats) {
              stats = {
                security: parseInt(matchStats[1]),
                syncRate: parseInt(matchStats[2]),
                precision: parseInt(matchStats[3]),
                power: parseInt(matchStats[4])
              };
            }
          }

          const cleanDesc = d.description ? d.description.replace(/\[CONFIG_BLOCK:.*\]/, "").split("||")[0].trim() : "No record available.";

          customList.push({
            id: docSnapshot.id,
            name: d.title || "Unknown pilot",
            game: d.meta || "Neural Node",
            description: cleanDesc,
            classType: classT,
            accentColor: color,
            syncLevel: stats.syncRate,
            meshStyle: style,
            stats: stats,
            isCustom: true
          });
        });

        setCharacters([...PRESET_CHARACTERS, ...customList]);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.LIST, 'metaEntities');
        } catch (loggedErr) {
          console.error("Failed to resolve custom Character logs:", loggedErr);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchCustomCandidates();

    return () => {
      active = false;
    };
  }, [currentUserUid, isLocalOrPublic]);

  // Handle active holographic cylinder rotation dragging
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    lastMousePosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastMousePosRef.current.x;
    const dy = e.clientY - lastMousePosRef.current.y;
    
    yawRef.current += dx * 0.007;
    pitchRef.current = Math.max(-Math.PI/2 + 0.1, Math.min(Math.PI/2 - 0.1, pitchRef.current + dy * 0.007));
    
    lastMousePosRef.current = { x: e.clientX, y: e.clientY };
  };

  // Support responsive single-finger touch dragging on mobile/tablet screens
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1) {
      draggingRef.current = true;
      lastMousePosRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!draggingRef.current || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - lastMousePosRef.current.x;
    const dy = e.touches[0].clientY - lastMousePosRef.current.y;
    
    yawRef.current += dx * 0.007;
    pitchRef.current = Math.max(-Math.PI/2 + 0.1, Math.min(Math.PI/2 - 0.1, pitchRef.current + dy * 0.007));
    
    lastMousePosRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  useEffect(() => {
    const handleMouseUpGlobal = () => {
      draggingRef.current = false;
    };
    window.addEventListener('mouseup', handleMouseUpGlobal);
    window.addEventListener('touchend', handleMouseUpGlobal);
    return () => {
      window.removeEventListener('mouseup', handleMouseUpGlobal);
      window.removeEventListener('touchend', handleMouseUpGlobal);
    };
  }, []);

  const handleResetRotation = () => {
    pitchRef.current = 0.4;
    yawRef.current = 0.5;
  };

  // 3D Canvas rendering implementation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animFrameId: number;

    // Define 3D volumetric particles inside the cylinder
    const sparksArray: { x: number; y: number; z: number; speed: number; size: number; opacity: number }[] = [];
    const initSparks = (density: number) => {
      sparksArray.length = 0;
      for (let i = 0; i < density; i++) {
        const angle = Math.random() * Math.PI * 2;
        const rad = Math.random() * radius * 0.8;
        sparksArray.push({
          x: Math.cos(angle) * rad,
          y: (Math.random() - 0.5) * height,
          z: Math.sin(angle) * rad,
          speed: 0.3 + Math.random() * 0.8,
          size: 1 + Math.random() * 2,
          opacity: 0.2 + Math.random() * 0.8
        });
      }
    };
    initSparks(particleDensity);

    // Vector rotation and perspective mathematics
    const rotateAndProject = (x: number, y: number, z: number, yaw: number, pitch: number, width: number, heightCanvas: number) => {
      // Rotate around Y axis (yaw)
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;

      // Rotate around X axis (pitch)
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;

      // Camera coordinates Setup
      const cameraDistance = 250;
      const fov = 200;

      // Perspective scale factor
      const zDepth = z2 + cameraDistance;
      const scale = fov / Math.max(1, zDepth);

      const screenX = x1 * scale + width / 2;
      const screenY = y2 * scale + heightCanvas / 2;

      return { x: screenX, y: screenY, zDepth, scale, visible: zDepth > 10 };
    };

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      timeRef.current += 0.05;
      const time = timeRef.current;

      // Sub-bass audio expansion simulation
      const basePulseScale = audioReactive 
        ? 1.0 + Math.sin(time * 1.8) * 0.08 * (selectedChar.syncLevel / 100)
        : 1.0;

      // Real-time automated rotation
      if (isAutoRotating && !draggingRef.current) {
        yawRef.current += rotationSpeedY;
        pitchRef.current += rotationSpeedX;
      }

      const activeColor = selectedChar.accentColor;
      const currentMeshStyle = selectedChar.meshStyle;

      // Draw volumetric cyber sparks rising up inside the containment vessel
      ctx.shadowBlur = 0;
      sparksArray.forEach(spark => {
        spark.y -= spark.speed;
        if (spark.y < -height / 2) {
          spark.y = height / 2;
          const angle = Math.random() * Math.PI * 2;
          const rad = Math.random() * radius * 0.8;
          spark.x = Math.cos(angle) * rad;
          spark.z = Math.sin(angle) * rad;
        }

        const proj = rotateAndProject(spark.x, spark.y, spark.z, yawRef.current, pitchRef.current, w, h);
        if (proj.visible) {
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, spark.size * (proj.scale / 1.5), 0, Math.PI * 2);
          ctx.fillStyle = activeColor;
          ctx.globalAlpha = spark.opacity * (150 / proj.zDepth); // depth cueing
          ctx.fill();
        }
      });
      ctx.globalAlpha = 1.0;

      // Generate cylinder mesh vertices based on tessellation segments
      const hSegs = currentMeshStyle === 'Solid Octagonal' ? 8 : horizSegments;
      const vSegs = vertSegments;
      
      const vertices: { x: number; y: number; z: number }[][] = [];
      for (let v = 0; v <= vSegs; v++) {
        const ringY = ((v / vSegs) - 0.5) * height;
        const ringVerts: { x: number; y: number; z: number }[] = [];

        for (let hz = 0; hz < hSegs; hz++) {
          const angle = (hz / hSegs) * Math.PI * 2;
          
          let dynamicRadius = radius * basePulseScale;

          // Style-specific mesh algorithms
          if (currentMeshStyle === 'Magnetic Wave') {
            dynamicRadius *= (1.0 + Math.sin(angle * 3 + time * 1.5) * 0.15 * Math.sin((v / vSegs) * Math.PI));
          } else if (currentMeshStyle === 'Double Helix') {
            const isHelixPoint = hz === Math.floor(hSegs * (v / vSegs)) % hSegs || hz === Math.floor(hSegs * (v / vSegs) + hSegs / 2) % hSegs;
            if (!isHelixPoint) dynamicRadius *= 0.1; // contract non-helix point for helical spiral view
          }

          ringVerts.push({
            x: Math.cos(angle) * dynamicRadius,
            y: ringY,
            z: Math.sin(angle) * dynamicRadius
          });
        }
        vertices.push(ringVerts);
      }

      // Projection mapping of cylinder vertices
      const projectedVertices: { x: number; y: number; zDepth: number; scale: number; visible: boolean }[][] = [];
      for (let r = 0; r < vertices.length; r++) {
        const projRing: { x: number; y: number; zDepth: number; scale: number; visible: boolean }[] = [];
        for (let c = 0; c < vertices[r].length; c++) {
          const v = vertices[r][c];
          projRing.push(rotateAndProject(v.x, v.y, v.z, yawRef.current, pitchRef.current, w, h));
        }
        projectedVertices.push(projRing);
      }

      // Draw bottom structural base tracker dial
      const baseDiameter = radius * basePulseScale * 1.3;
      ctx.lineWidth = 1;
      ctx.strokeStyle = `${activeColor}40`;
      
      ctx.beginPath();
      for (let rIdx = 0; rIdx < 16; rIdx++) {
        const angle = (rIdx / 16) * Math.PI * 2 + time * 0.1;
        const outerP = rotateAndProject(Math.cos(angle) * baseDiameter, height / 2 + 10, Math.sin(angle) * baseDiameter, yawRef.current, pitchRef.current, w, h);
        const innerP = rotateAndProject(Math.cos(angle) * (baseDiameter - 8), height / 2 + 10, Math.sin(angle) * (baseDiameter - 8), yawRef.current, pitchRef.current, w, h);
        if (outerP.visible && innerP.visible) {
          ctx.moveTo(innerP.x, innerP.y);
          ctx.lineTo(outerP.x, outerP.y);
        }
      }
      ctx.stroke();

      // Draw structural caps (Top and Bottom Base Rings)
      const ringTops = projectedVertices[0];
      const ringBots = projectedVertices[projectedVertices.length - 1];

      const drawBaseRings = (ring: typeof ringTops) => {
        ctx.beginPath();
        for (let i = 0; i <= ring.length; i++) {
          const pt = ring[i % ring.length];
          if (pt.visible) {
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
        }
        ctx.closePath();
        ctx.strokeStyle = activeColor;
        ctx.lineWidth = 2;
        ctx.stroke();
      };
      
      if (currentMeshStyle !== 'Double Helix') {
        drawBaseRings(ringTops);
        drawBaseRings(ringBots);
      }

      // Draw Cylinder Mesh according to chosen rendering mode
      ctx.lineWidth = 1;
      
      if (renderMode === 'wireframe' || renderMode === 'combined') {
        // Horizontal Rings
        for (let r = 0; r < projectedVertices.length; r++) {
          // Skip intermediate rings for Dual Ring turbines
          if (currentMeshStyle === 'Dual Ring' && r > 0 && r < projectedVertices.length - 1) {
            continue;
          }

          ctx.beginPath();
          const ring = projectedVertices[r];
          for (let c = 0; c <= ring.length; c++) {
            const pt = ring[c % ring.length];
            const originalDepth = vertices[r][c % ring.length].z; // dynamic alpha based on genuine depth
            
            ctx.shadowBlur = renderMode === 'combined' ? 4 : 0;
            ctx.shadowColor = activeColor;

            if (pt.visible) {
              // Fade out background lines for volumetric realism
              ctx.strokeStyle = originalDepth > 0 ? `${activeColor}20` : `${activeColor}80`;
              if (c === 0) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            }
          }
          ctx.stroke();
        }

        // Vertical Struts
        if (currentMeshStyle !== 'Dual Ring') {
          for (let c = 0; c < hSegs; c++) {
            ctx.beginPath();
            for (let r = 0; r < vSegs; r++) {
              const pt1 = projectedVertices[r][c];
              const pt2 = projectedVertices[r + 1][c];
              const originalDepth = vertices[r][c].z;

              if (pt1.visible && pt2.visible) {
                ctx.strokeStyle = originalDepth > 0 ? `${activeColor}15` : `${activeColor}70`;
                ctx.moveTo(pt1.x, pt1.y);
                ctx.lineTo(pt2.x, pt2.y);
              }
            }
            ctx.stroke();
          }
        }
      }

      // Solid glass face fills
      if (renderMode === 'solid' || renderMode === 'combined') {
        ctx.shadowBlur = 0;
        for (let r = 0; r < vSegs; r++) {
          if (currentMeshStyle === 'Dual Ring' || !vertices[r] || !vertices[r + 1]) break;
          for (let c = 0; c < hSegs; c++) {
            // Sort polygons by depth so front faces override back faces (painter algorithm)
            const next_c = (c + 1) % hSegs;
            const item1 = vertices[r][c];
            const item2 = vertices[r][next_c];
            if (!item1 || !item2) continue;

            const d1 = item1.z;
            const d2 = item2.z;
            
            // Only render front-facing polygons
            if (d1 < 0 && d2 < 0) {
              const p1 = projectedVertices[r]?.[c];
              const p2 = projectedVertices[r]?.[next_c];
              const p3 = projectedVertices[r + 1]?.[next_c];
              const p4 = projectedVertices[r + 1]?.[c];

              if (p1 && p2 && p3 && p4 && p1.visible && p2.visible && p3.visible && p4.visible) {
                ctx.beginPath();
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p2.x, p2.y);
                ctx.lineTo(p3.x, p3.y);
                ctx.lineTo(p4.x, p4.y);
                ctx.closePath();

                ctx.fillStyle = `${activeColor}0A`;
                ctx.fill();
                ctx.strokeStyle = `${activeColor}30`;
                ctx.stroke();
              }
            }
          }
        }
      }

      // Render vertex highlight points
      if (renderMode === 'points' || renderMode === 'combined') {
        ctx.shadowBlur = renderMode === 'combined' ? 6 : 0;
        ctx.shadowColor = activeColor;
        
        for (let r = 0; r < projectedVertices.length; r++) {
          if (currentMeshStyle === 'Dual Ring' && r > 0 && r < projectedVertices.length - 1) {
            continue;
          }
          for (let c = 0; c < hSegs; c++) {
            const pt = projectedVertices[r][c];
            const originalDepth = vertices[r][c].z;
            if (pt.visible) {
              ctx.beginPath();
              // Depth-scaling node points
              const pointRadius = (originalDepth > 0 ? 1.5 : 3.5) * (pt.scale / 1.5);
              ctx.arc(pt.x, pt.y, pointRadius, 0, Math.PI * 2);
              ctx.fillStyle = originalDepth > 0 ? `${activeColor}60` : activeColor;
              ctx.fill();
            }
          }
        }
      }

      // Draw volumetric holographic scanner sweep ring
      const sweepYPercent = 0.5 + Math.sin(time * sweepRate) * 0.5; // oscillate between 0 and 1
      const sweepY = (sweepYPercent - 0.5) * height;

      // Draw horizontal scanner sweep ring
      ctx.shadowBlur = 15;
      ctx.shadowColor = activeColor;
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = activeColor;
      ctx.beginPath();
      
      const sweepSegments = 32;
      const sweepR = radius * basePulseScale * 1.15;
      for (let s = 0; s <= sweepSegments; s++) {
        const sweepAngle = (s / sweepSegments) * Math.PI * 2;
        const scanPt = rotateAndProject(Math.cos(sweepAngle) * sweepR, sweepY, Math.sin(sweepAngle) * sweepR, yawRef.current, pitchRef.current, w, h);
        if (scanPt.visible) {
          if (s === 0) ctx.moveTo(scanPt.x, scanPt.y);
          else ctx.lineTo(scanPt.x, scanPt.y);
        }
      }
      ctx.stroke();
      ctx.shadowBlur = 0; // reset glow

      // Draw holographic inner core hologram (character core silhouette proxy)
      const coreH = height * 0.6;
      const coreR = radius * 0.25 * basePulseScale;
      ctx.strokeStyle = `${activeColor}80`;
      ctx.lineWidth = 1;
      
      // Vertical rotating central energy spindle
      for (let spindleIdx = 0; spindleIdx < 3; spindleIdx++) {
        const rotAngle = (spindleIdx / 3) * Math.PI + time * 0.4;
        const coreTop = rotateAndProject(Math.cos(rotAngle) * coreR, -coreH/2, Math.sin(rotAngle) * coreR, yawRef.current, pitchRef.current, w, h);
        const coreBot = rotateAndProject(-Math.cos(rotAngle) * coreR, coreH/2, -Math.sin(rotAngle) * coreR, yawRef.current, pitchRef.current, w, h);
        if (coreTop.visible && coreBot.visible) {
          ctx.beginPath();
          ctx.moveTo(coreTop.x, coreTop.y);
          ctx.lineTo(coreBot.x, coreBot.y);
          ctx.stroke();
        }
      }

      // Ambient system stats projection metrics hovering beside cylinder
      ctx.fillStyle = "#475569";
      ctx.font = "8px monospace";
      ctx.shadowBlur = 0;

      animFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animFrameId);
    };
  }, [selectedChar, radius, height, horizSegments, vertSegments, rotationSpeedY, rotationSpeedX, renderMode, sweepRate, particleDensity, audioReactive, isAutoRotating, dimensions]);

  // Create custom character node and persist it inside the /metaEntities Firestore collection
  const handleCreateCustomCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newGame.trim()) return;

    const charId = "e_" + Math.random().toString(36).substring(2, 11);
    
    const safeName = newName.trim().slice(0, 200);
    const safeGame = newGame.trim().slice(0, 100);
    const configSuffix = ` || [CONFIG_BLOCK: Color:${newColor};Class:${newClass};Style:${newStyle};Stats:S${secStat},Y${syncStat},P${precStat},W${powerStat}]`;
    const maxDescLen = Math.max(0, 1000 - configSuffix.length);
    const formattedDesc = `${newDesc.trim().slice(0, maxDescLen)}${configSuffix}`.slice(0, 1000);

    const newCharEntity = {
      id: charId,
      userId: currentUserUid,
      title: safeName,
      type: "Character",
      description: formattedDesc,
      status: "Synced" as const,
      meta: safeGame,
      createdAt: serverTimestamp()
    };

    try {
      setLoading(true);
      if (!isLocalOrPublic) {
        await setDoc(doc(db, 'metaEntities', charId), newCharEntity);
      }
      
      // Update local state immediately
      const appendedChar: Character = {
        id: charId,
        name: newName,
        game: newGame,
        description: newDesc,
        classType: newClass,
        accentColor: newColor,
        syncLevel: syncStat,
        meshStyle: newStyle,
        stats: {
          security: secStat,
          syncRate: syncStat,
          precision: precStat,
          power: powerStat
        },
        isCustom: true
      };

      setCharacters(prev => [...prev, appendedChar]);
      setSelectedChar(appendedChar);
      setShowAddForm(false);
      
      // Reset form fields
      setNewName('');
      setNewGame('');
      setNewDesc('');
      setNewClass('Duelist');
      setNewColor('#d946ef');
      setNewStyle('Volumetric');
    } catch (err) {
      console.error("Failed to compile new Character entity in Firestore:", err);
      handleFirestoreError(err, OperationType.CREATE, `metaEntities/${charId}`);
    } finally {
      setLoading(false);
    }
  };

  // Delete custom character record from Firestore database
  const handleDeleteCharacter = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();

    try {
      setLoading(true);
      if (!isLocalOrPublic) {
        await deleteDoc(doc(db, 'metaEntities', id));
      }
      
      setCharacters(prev => prev.filter(c => c.id !== id));
      if (selectedChar.id === id) {
        setSelectedChar(PRESET_CHARACTERS[0]);
      }
    } catch (err) {
      console.error("Failed to delete character entity:", err);
      handleFirestoreError(err, OperationType.DELETE, `metaEntities/${id}`);
    } finally {
      setLoading(false);
    }
  };

  // Neural simulation trigger
  const triggerNeuralLink = () => {
    setLinkActive(true);
    setLinkedLog(prev => [
      `[${new Date().toLocaleTimeString()}] UPLINK REQUEST INITIATED...`,
      `[${new Date().toLocaleTimeString()}] ACCESSING SECTOR CORE '${selectedChar.name.toUpperCase()}'`,
      `[${new Date().toLocaleTimeString()}] INJECTING SUB-GRID MATRIX WITH ACCENT ${selectedChar.accentColor}`,
      ...prev
    ]);

    setTimeout(() => {
      setLinkedLog(prev => [
        `[${new Date().toLocaleTimeString()}] SECURE ENCRYPTED HANDSHAKE VERIFIED: EMULATOR PROTOCOL SECURED.`,
        `[${new Date().toLocaleTimeString()}] SYNC COEFFICIENT REACHED: ${selectedChar.syncLevel}% EXPECTATION MATCH.`,
        ...prev
      ]);
    }, 1500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* 1. Rotatable 3D Cylinder Visualizer Card (lg:col-span-8) */}
      <div className="lg:col-span-8 space-y-6">
        <div className="relative group rounded-3xl bg-slate-950 border border-slate-800 p-1 overflow-hidden shadow-2xl">
          <div className="absolute -inset-[1px] bg-gradient-to-r from-cyan-500/20 via-violet-500/20 to-cyan-500/20 rounded-3xl opacity-50 blur-sm" />
          
          <div className="relative rounded-[22px] bg-slate-950/90 backdrop-blur-2xl p-6">
            {/* Hologram Header Info */}
            <div className="flex items-center justify-between border-b border-slate-900 pb-4 mb-4">
              <div className="flex items-center gap-3">
                <div 
                  className="w-3 h-3 rounded-full animate-ping"
                  style={{ backgroundColor: selectedChar.accentColor }}
                />
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-[0.2em]" style={{ color: selectedChar.accentColor }}>
                    Projector Vessel Active
                  </span>
                  <h3 className="text-xl font-black tracking-tighter text-white uppercase italic mt-0.5">
                    {selectedChar.name}
                  </h3>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-mono text-slate-500 uppercase">SYNC INTEGRITY</span>
                <div className="text-lg font-black text-white italic tracking-tighter font-mono" style={{ color: selectedChar.accentColor }}>
                  {selectedChar.syncLevel}%
                </div>
              </div>
            </div>

            {/* Central 3D Projection Canvas View */}
            <div 
              ref={containerRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              className="relative flex items-center justify-center bg-radial from-slate-900/60 to-slate-950/10 min-h-[380px] rounded-2xl border border-slate-900 overflow-hidden cursor-grab active:cursor-grabbing select-none"
            >
              {loading && (
                <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px] z-20 flex flex-col items-center justify-center gap-3">
                   <div className="w-10 h-10 rounded-xl border border-cyan-500/30 flex items-center justify-center relative animate-pulse">
                      <div className="absolute inset-1.5 rounded-lg bg-gradient-to-tr from-cyan-400 to-violet-500 animate-spin" style={{ animationDuration: '4s' }} />
                   </div>
                   <span className="text-[9px] font-mono text-cyan-400 uppercase tracking-[0.2em] animate-pulse">Syncing Database Matrix...</span>
                </div>
              )}

              {/* Sci-Fi Navigation Camera Panel */}
              <div 
                className="absolute top-4 left-4 z-20 flex items-center gap-1 bg-slate-900/60 p-1 rounded-lg border border-slate-800 backdrop-blur-md font-mono"
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-1 px-1.5 py-0.5 border-r border-slate-800 select-none">
                  <Sliders className="w-2.5 h-2.5 text-cyan-400" />
                  <span className="text-[8px] font-bold tracking-wider text-slate-400 uppercase">CAM-GRID</span>
                </div>
                
                <button
                  type="button"
                  onClick={() => setIsAutoRotating(!isAutoRotating)}
                  className={`px-1.5 py-0.5 rounded text-[8px] uppercase tracking-wider transition-all flex items-center gap-1 ${
                    isAutoRotating 
                      ? 'bg-slate-950/80 text-cyan-400 font-bold border border-cyan-500/20' 
                      : 'bg-slate-950/30 text-slate-500 hover:text-slate-300'
                  }`}
                  title={isAutoRotating ? "Pause Automated Rotation" : "Resume Automated Rotation"}
                >
                  {isAutoRotating ? (
                    <>
                      <Pause className="w-2 h-2 text-cyan-400 animate-pulse" />
                      <span>SPINNING</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-2 h-2 text-slate-500" />
                      <span>PAUSED</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleResetRotation}
                  className="px-1.5 py-0.5 rounded text-[8px] bg-slate-950/30 text-slate-500 hover:text-white hover:bg-slate-950/60 transition-all flex items-center gap-1 border border-transparent hover:border-slate-800"
                  title="Reset showcase angle"
                >
                  <RotateCw className="w-2 h-2" />
                  <span>RESET</span>
                </button>
              </div>

              {/* Floating Drag-to-Rotate Interactive Information Tip */}
              <div className="absolute top-14 left-1/2 -translate-x-1/2 text-center pointer-events-none z-10 select-none animate-pulse" style={{ animationDuration: '4s' }}>
                <span className="text-[8px] font-mono tracking-widest text-slate-500 uppercase bg-slate-950/40 px-2 py-0.5 rounded border border-slate-900/30">
                  ◄ Drag anywhere or swipe to spin & inspect character model ►
                </span>
              </div>

              {/* Corner Sci-fi Reticles */}
              <div className="absolute top-4 left-4 border-t border-l border-slate-800 w-4 h-4 pointer-events-none" />
              <div className="absolute top-4 right-4 border-t border-r border-slate-800 w-4 h-4 pointer-events-none" />
              <div className="absolute bottom-4 left-4 border-b border-l border-slate-800 w-4 h-4 pointer-events-none" />
              <div className="absolute bottom-4 right-4 border-b border-r border-slate-800 w-4 h-4 pointer-events-none" />

              {/* Dynamic Scanning Grid Background */}
              <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_49%,rgba(34,211,238,0.015)_50%,transparent_51%)] bg-[length:100%_24px] pointer-events-none" />

              <canvas
                ref={canvasRef}
                width={dimensions.width}
                height={dimensions.height}
                role="img"
                aria-label={`3D holographic cylinder projection for ${selectedChar.name}`}
                className="relative z-10 max-w-full pointer-events-none"
              />

              {/* Holographic Watermark Stats Overlay */}
              <div className="absolute bottom-6 left-6 font-mono text-[9px] text-slate-500 space-y-1 select-none pointer-events-none">
                <div>GEOMETRIC RADIUS: {radius} Units</div>
                <div>VERTICES: {horizSegments * (vertSegments + 1)} Nodes</div>
                <div>SCANNER SWEEP: {sweepRate} Hz</div>
                <div className="flex items-center gap-1">
                  RENDER ENGINE: 
                  <span className="text-cyan-400 font-bold uppercase">{renderMode}</span>
                </div>
              </div>

              {/* Active Core Tech Mode display */}
              <div className="absolute bottom-6 right-6 font-mono text-[9px] text-slate-500 select-none pointer-events-none text-right space-y-1">
                <div>MATRIX PROFILE: {selectedChar.meshStyle.toUpperCase()}</div>
                <div>ORIGIN GAME: {selectedChar.game.toUpperCase()}</div>
                <div>CLASS: {selectedChar.classType.toUpperCase()}</div>
                <div className="flex items-center gap-1.5 justify-end">
                  STATUS: <span className="text-emerald-400 font-bold">ONLINE</span>
                </div>
              </div>

              {/* Quick Preset Projection Modes */}
              <div className="absolute top-4 right-4 z-20 flex gap-1 bg-slate-900/60 p-1 rounded-lg border border-slate-800 backdrop-blur-md">
                {(['points', 'wireframe', 'solid', 'combined'] as const).map(mode => (
                  <button
                    key={mode}
                    onClick={() => setRenderMode(mode)}
                    className={`px-2 py-1 rounded text-[9px] font-mono uppercase tracking-wider transition-all ${
                      renderMode === mode 
                        ? 'bg-slate-950 text-white font-bold border border-slate-800' 
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                    title={`Toggle ${mode} mode`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Character Description Bio & Synced Actions */}
            <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-8">
                <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest block mb-1">CHARACTER DECRYPT-KEY DATA</span>
                <p className="text-xs text-slate-300 leading-relaxed italic">
                  "{selectedChar.description}"
                </p>
              </div>
              <div className="md:col-span-4 flex justify-end gap-3">
                <button
                  onClick={triggerNeuralLink}
                  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white font-bold font-mono text-[10px] uppercase tracking-wider py-3 px-4 rounded-xl transition-all shadow-lg shadow-cyan-500/10"
                >
                  <Cpu size={14} className="animate-spin-slow" />
                  Initiate Link
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Real-time Performance Metrics & Radar Logs (Bento style) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Attributes Radar Bars */}
          <div className="rounded-3xl bg-slate-950/60 border border-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2 mb-2">
              <Zap size={16} className="text-cyan-400" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Tactical Attributes Matrix</span>
            </div>
            
            <div className="space-y-3 pt-1">
              {[
                { name: 'Neural Security Barrier', score: selectedChar.stats.security, color: 'from-blue-500 to-purple-600' },
                { name: 'Sync Wave Convergence', score: selectedChar.stats.syncRate, color: 'from-purple-500 to-fuchsia-600' },
                { name: 'Precision Output', score: selectedChar.stats.precision, color: 'from-emerald-500 to-teal-600' },
                { name: 'Destructive Power', score: selectedChar.stats.power, color: 'from-orange-500 to-red-600' }
              ].map((stat, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between items-center text-[10px] font-mono">
                    <span className="text-slate-500 uppercase tracking-tight">{stat.name}</span>
                    <span className="text-white font-semibold">{stat.score}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-950">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${stat.score}%` }}
                      transition={{ duration: 0.6 }}
                      className={`h-full bg-gradient-to-r ${stat.color}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Terminal Communications Log */}
          <div className="rounded-3xl bg-slate-950/60 border border-slate-900 p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Layers size={16} className="text-violet-400" />
                  <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Neural Sync Console</span>
                </div>
                {linkActive && <span className="text-[8px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded animate-pulse">UPLINK ACTIVE</span>}
              </div>
              
              <div className="h-28 overflow-y-auto font-mono text-[9px] text-slate-500 space-y-1.5 pr-2 scrollbar-none">
                {linkedLog.map((log, i) => (
                  <div key={i} className={i === 0 ? "text-cyan-400" : "text-slate-500"}>
                    {log}
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-900/60 pt-3 flex justify-between items-center">
              <span className="text-[8px] font-mono text-slate-600 uppercase">Sector Terminal 5</span>
              <button 
                onClick={() => setLinkedLog(["Protocol idle. Standby."])}
                className="text-[9px] font-mono text-slate-500 hover:text-slate-300 uppercase transition-colors"
              >
                Clear Console
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Catalogue Selection Panel (lg:col-span-4) */}
      <div className="lg:col-span-4 space-y-6">
        
        {/* Character Selector Listing */}
        <div className="rounded-3xl bg-slate-950 border border-slate-900 p-6 flex flex-col">
          <div className="flex items-center justify-between mb-5 pb-3 border-b border-slate-900">
            <div>
              <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest">AETHER CORE CATALOGUE</span>
              <h4 className="text-sm font-black text-white uppercase italic tracking-tighter">Sync Candidates</h4>
            </div>
            <button 
              onClick={() => setShowAddForm(!showAddForm)}
              className="p-1 px-2.5 bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 border border-violet-500/20 rounded-xl flex items-center gap-1.5 transition-all text-[10px] font-mono uppercase tracking-widest"
            >
              {showAddForm ? "View list" : <><Plus size={12} /> Add pilot</>}
            </button>
          </div>

          <AnimatePresence mode="wait">
            {!showAddForm ? (
              <motion.div 
                key="list"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-3 max-h-[360px] overflow-y-auto pr-1"
              >
                {characters.map((char) => {
                  const isSelected = selectedChar.id === char.id;
                  return (
                    <div
                      key={char.id}
                      onClick={() => setSelectedChar(char)}
                      className={`group p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected 
                          ? 'bg-slate-900/30 border-slate-800' 
                          : 'bg-transparent border-slate-950 hover:bg-slate-900/25'
                      }`}
                      style={{ borderLeft: isSelected ? `4px solid ${char.accentColor}` : undefined }}
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] font-mono text-slate-500 uppercase">{char.classType}</span>
                            {char.isCustom && (
                              <span className="text-[7px] font-mono bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 px-1 py-0.2 rounded font-bold uppercase tracking-tighter">CUSTOM</span>
                            )}
                          </div>
                          <h5 className={`text-sm font-bold uppercase italic tracking-tight transition-colors ${isSelected ? 'text-white' : 'text-slate-400 group-hover:text-slate-100'}`} style={{ color: isSelected ? char.accentColor : undefined }}>
                            {char.name}
                          </h5>
                          <span className="text-[10px] font-mono text-slate-500 uppercase block mt-0.5">{char.game}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-slate-400">{char.syncLevel}%</span>
                          {char.isCustom && (
                            <button
                              type="button"
                              onClick={(e) => handleDeleteCharacter(char.id, e)}
                              className="p-1 hover:bg-red-500/15 border border-transparent hover:border-red-500/20 text-slate-600 hover:text-red-400 rounded transition-all"
                              aria-label={`Delete custom pilot ${char.name}`}
                              title="Delete pilot profile"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            ) : (
              <motion.form 
                key="form"
                onSubmit={handleCreateCustomCharacter}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                <div className="space-y-1">
                  <label className="text-[9px] font-mono text-slate-500 uppercase tracking-wider block">Pilot Name</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="E.g., Cybernetic Wolverine..."
                    className="w-full bg-slate-950 border border-slate-900 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:border-cyan-500/50 text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-mono text-slate-500 uppercase tracking-wider block">Origin Game</label>
                  <input
                    type="text"
                    required
                    value={newGame}
                    onChange={(e) => setNewGame(e.target.value)}
                    placeholder="E.g., Marvel Rivals, Cyberpunk..."
                    className="w-full bg-slate-950 border border-slate-900 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:border-cyan-500/50 text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-mono text-slate-500 uppercase tracking-wider block">Bio / Neural Desc</label>
                  <textarea
                    required
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Provide candidate biography profile config..."
                    rows={2}
                    className="w-full bg-slate-950 border border-slate-900 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:border-cyan-500/50 text-white resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[9px] font-mono text-slate-500 uppercase tracking-wider block">Class Archetype</label>
                    <select
                      value={newClass}
                      onChange={(e) => setNewClass(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-900 rounded-xl px-2.5 py-2 text-xs font-mono focus:outline-none focus:border-cyan-500/50 text-white"
                    >
                      <option value="Duelist">Duelist</option>
                      <option value="Vanguard">Vanguard</option>
                      <option value="Infiltrator">Infiltrator</option>
                      <option value="Speedster">Speedster</option>
                      <option value="Controller">Controller</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] font-mono text-slate-500 uppercase tracking-wider block">Neon Accent</label>
                    <div className="flex gap-1">
                      {[
                        { hex: '#d946ef', name: 'pink' },
                        { hex: '#22d3ee', name: 'cyan' },
                        { hex: '#f59e0b', name: 'orange' },
                        { hex: '#10b981', name: 'green' },
                        { hex: '#ef4444', name: 'red' }
                      ].map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setNewColor(c.hex)}
                          aria-label={`Select ${c.name} neon accent`}
                          aria-pressed={newColor === c.hex}
                          className="w-6 h-6 rounded-full border border-slate-900 relative transition-all"
                          style={{ backgroundColor: c.hex }}
                        >
                          {newColor === c.hex && <Check size={10} className="text-white absolute inset-0 m-auto" />}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-mono text-slate-500 uppercase tracking-wider block">Cylinder Projection matrix</label>
                  <select
                    value={newStyle}
                    onChange={(e) => setNewStyle(e.target.value as 'Volumetric' | 'Double Helix' | 'Solid Octagonal' | 'Dual Ring' | 'Magnetic Wave')}
                    className="w-full bg-slate-950 border border-slate-900 rounded-xl px-2.5 py-2 text-xs font-mono focus:outline-none focus:border-cyan-500/50 text-white"
                  >
                    <option value="Volumetric">Volumetric Core</option>
                    <option value="Double Helix">Double Helix Spiral</option>
                    <option value="Solid Octagonal">Solid Octagon Column</option>
                    <option value="Dual Ring">Dual Turbine Rings</option>
                    <option value="Magnetic Wave">Magnetic field weave</option>
                  </select>
                </div>

                {/* Stat sliders */}
                <div className="space-y-2 border-t border-slate-900 pt-3">
                  <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest block">INITIAL SYSTEM SPECIFICATION</span>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[8px] font-mono text-slate-500"><span className="uppercase">Security:</span><span>{secStat}</span></div>
                      <input type="range" min="10" max="100" value={secStat} onChange={(e) => setSecStat(Number(e.target.value))} className="w-full accent-violet-500 h-1" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[8px] font-mono text-slate-500"><span className="uppercase">Sync %:</span><span>{syncStat}</span></div>
                      <input type="range" min="10" max="100" value={syncStat} onChange={(e) => setSyncStat(Number(e.target.value))} className="w-full h-1 accent-cyan-500" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[8px] font-mono text-slate-500"><span className="uppercase">Precision:</span><span>{precStat}</span></div>
                      <input type="range" min="10" max="100" value={precStat} onChange={(e) => setPrecStat(Number(e.target.value))} className="w-full h-1 accent-emerald-500" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[8px] font-mono text-slate-500"><span className="uppercase">Power:</span><span>{powerStat}</span></div>
                      <input type="range" min="10" max="100" value={powerStat} onChange={(e) => setPowerStat(Number(e.target.value))} className="w-full h-1 accent-red-500" />
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="w-1/2 bg-slate-900 hover:bg-slate-800 text-slate-400 font-bold font-mono text-[9px] uppercase tracking-wider py-2.5 rounded-xl transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="w-1/2 bg-violet-600 hover:bg-violet-500 text-white font-bold font-mono text-[9px] uppercase tracking-wider py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5"
                  >
                    <Sparkles size={12} /> Sync Save
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        {/* Dynamic Matrix Sizer Tuning Modifiers */}
        <div className="rounded-3xl bg-slate-950 border border-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-900">
            <Sliders size={16} className="text-cyan-400" />
            <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Projection Adjustments</span>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-[9px] font-mono">
                <span className="text-slate-500 uppercase">Cylinder Radius</span>
                <span className="text-cyan-400 font-bold">{radius} px</span>
              </div>
              <input 
                type="range" 
                min="40" 
                max="110" 
                value={radius} 
                onChange={(e) => setRadius(Number(e.target.value))}
                className="w-full h-1.5 bg-slate-900 rounded-lg appearance-none cursor-pointer accent-cyan-400" 
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[9px] font-mono">
                <span className="text-slate-500 uppercase">Projection Height</span>
                <span className="text-violet-400 font-bold">{height} px</span>
              </div>
              <input 
                type="range" 
                min="80" 
                max="180" 
                value={height} 
                onChange={(e) => setHeight(Number(e.target.value))}
                className="w-full h-1.5 bg-slate-900 rounded-lg appearance-none cursor-pointer accent-violet-500" 
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[9px] font-mono">
                <span className="text-slate-500 uppercase">Scanner Sweep Rate</span>
                <span className="text-emerald-400 font-bold">{sweepRate.toFixed(1)} Hz</span>
              </div>
              <input 
                type="range" 
                min="0.5" 
                max="3.0" 
                step="0.1"
                value={sweepRate} 
                onChange={(e) => setSweepRate(Number(e.target.value))}
                className="w-full h-1.5 bg-slate-900 rounded-lg appearance-none cursor-pointer accent-emerald-400" 
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-[9px] font-mono">
                  <span className="text-slate-500 uppercase">H-Tessellation</span>
                  <span className="text-slate-300 font-mono">{horizSegments}</span>
                </div>
                <input 
                  type="range" 
                  min="4" 
                  max="32" 
                  step="2"
                  value={horizSegments} 
                  onChange={(e) => setHorizSegments(Number(e.target.value))}
                  disabled={selectedChar.meshStyle === 'Solid Octagonal'}
                  className="w-full h-1 bg-slate-900 appearance-none cursor-not-allowed accent-cyan-500 disabled:opacity-25" 
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[9px] font-mono">
                  <span className="text-slate-500 uppercase">V-Tessellation</span>
                  <span className="text-slate-300 font-mono">{vertSegments}</span>
                </div>
                <input 
                  type="range" 
                  min="2" 
                  max="12" 
                  value={vertSegments} 
                  onChange={(e) => setVertSegments(Number(e.target.value))}
                  className="w-full h-1 bg-slate-900 appearance-none cursor-pointer accent-violet-500" 
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-slate-900/60 pt-3">
              <div className="space-y-1.5">
                <span className="text-[9px] font-mono text-slate-500 uppercase block mb-1">AUTOMATED AXIS SPEED</span>
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[8px] font-mono text-slate-500"><span>Y-Yaw:</span><span>{rotationSpeedY.toFixed(3)}</span></div>
                  <input type="range" min="0" max="0.03" step="0.001" value={rotationSpeedY} onChange={(e) => setRotationSpeedY(Number(e.target.value))} className="w-full h-1 accent-cyan-500" />
                  
                  <div className="flex justify-between text-[8px] font-mono text-slate-500"><span>X-Pitch:</span><span>{rotationSpeedX.toFixed(3)}</span></div>
                  <input type="range" min="0" max="0.01" step="0.0005" value={rotationSpeedX} onChange={(e) => setRotationSpeedX(Number(e.target.value))} className="w-full h-1 accent-violet-500" />
                </div>
              </div>

              <div className="space-y-3">
                <span className="text-[9px] font-mono text-slate-500 uppercase block">VOLUMETRIC PREFERENCE</span>
                
                <div className="flex items-center gap-1.5 mt-1.5">
                  <input
                    type="checkbox"
                    id="pulseCheck"
                    checked={audioReactive}
                    onChange={(e) => setAudioReactive(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-violet-500 focus:ring-violet-500/50 w-3 h-3 cursor-pointer"
                  />
                  <label htmlFor="pulseCheck" className="text-[9px] font-mono text-slate-400 select-none cursor-pointer uppercase">Sub-Bass Pulse</label>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[8px] font-mono text-slate-500 uppercase">
                    <span>Spark Density:</span><span>{particleDensity}</span>
                  </div>
                  <input 
                    type="range" 
                    min="5" 
                    max="50" 
                    value={particleDensity} 
                    onChange={(e) => setParticleDensity(Number(e.target.value))}
                    className="w-full h-1 bg-slate-900 accent-fuchsia-500" 
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
