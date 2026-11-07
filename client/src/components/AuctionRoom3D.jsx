import React, { useEffect, useState, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Text, Billboard, RoundedBox, Float } from '@react-three/drei';
import socket from '../services/socket';


const teams = ['CSK', 'MI', 'RCB', 'DC', 'KKR', 'PBKS', 'RR', 'SRH', 'LSG', 'GT'];

const teamColors = {
  CSK: '#f1c40f', MI: '#0984e3', RCB: '#e74c3c', DC: '#00a8ff', KKR: '#a55eea',
  PBKS: '#e11b22', RR: '#e84393', SRH: '#ff9f43', LSG: '#00d2d3', GT: '#1b4f9c',
};

/* =========================================================
   🪑 CHAIR — proper solid mesh, every geometry wrapped correctly
   ========================================================= */
function Chair({ position, rotation }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[0.55, 0.08, 0.55]} />
        <meshStandardMaterial color="#161616" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.8, 0.24]}>
        <boxGeometry args={[0.5, 0.6, 0.08]} />
        <meshStandardMaterial color="#161616" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.4, 12]} />
        <meshStandardMaterial color="#666" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.01, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 0.03, 24]} />
        <meshStandardMaterial color="#1a1a1a" />
      </mesh>
    </group>
  );
}

/* =========================================================
   💻 LAPTOP
   ========================================================= */
function Laptop({ position, rotation }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.01, 0]}>
        <boxGeometry args={[0.38, 0.02, 0.28]} />
        <meshStandardMaterial color="#c4c8cc" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.13, -0.13]} rotation={[-0.25, 0, 0]}>
        <boxGeometry args={[0.38, 0.24, 0.015]} />
        <meshStandardMaterial color="#0a0a0a" />
      </mesh>
      <mesh position={[0, 0.13, -0.118]} rotation={[-0.25, 0, 0]}>
        <planeGeometry args={[0.33, 0.2]} />
        <meshBasicMaterial color="#1f8fe0" />
      </mesh>
    </group>
  );
}

/* =========================================================
   🔴 ROUND FRANCHISE TABLE — sits in the sunken pit, facing stage
   ========================================================= */
function FranchiseTable({ name, index, total, activeBidder }) {
  const glowRef = useRef();
  const angle = (index / (total - 1)) * Math.PI * 0.85 + Math.PI * 0.075; // tighter, even arc
  const radius = 9.5;
  const x = Math.cos(angle) * radius;
  const z = -Math.sin(angle) * radius;
  const facingAngle = angle + Math.PI / 2; // rotate to face center stage

  const isBidding = activeBidder === name;
  const color = teamColors[name] || '#ffffff';

  useFrame((state) => {
    if (glowRef.current) {
      const pulse = isBidding ? 2.5 + Math.sin(state.clock.elapsedTime * 6) * 1.5 : 1;
      glowRef.current.material.emissiveIntensity = pulse;
    }
  });

  return (
    <group position={[x, 0, z]} rotation={[0, facingAngle, 0]}>
      {/* Table top */}
      <mesh position={[0, 0.75, 0]}>
        <cylinderGeometry args={[1.35, 1.35, 0.08, 48]} />
        <meshStandardMaterial color="#16191c" roughness={0.25} metalness={0.6} />
      </mesh>

      {/* Pedestal base */}
      <mesh position={[0, 0.37, 0]}>
        <cylinderGeometry args={[0.35, 0.55, 0.75, 32]} />
        <meshStandardMaterial color="#0a0c0e" metalness={0.4} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.7, 0.7, 0.04, 32]} />
        <meshStandardMaterial color="#0a0c0e" />
      </mesh>

      {/* Glowing team-colored rim */}
      <mesh ref={glowRef} position={[0, 0.79, 0]}>
        <torusGeometry args={[1.36, 0.025, 16, 64]} />
        <meshStandardMaterial
          color={isBidding ? '#ffffff' : color}
          emissive={isBidding ? '#ffffff' : color}
          emissiveIntensity={isBidding ? 3 : 1}
        />
      </mesh>

      {/* Laptops facing the stage */}
      <Laptop position={[-0.5, 0.79, -0.55]} rotation={[0, -0.4, 0]} />
      <Laptop position={[0.5, 0.79, -0.55]} rotation={[0, 0.4, 0]} />

      {/* Chairs around the back half */}
      <Chair position={[-0.95, 0, 0.65]} rotation={[0, Math.PI - 0.7, 0]} />
      <Chair position={[0, 0, 1.05]} rotation={[0, Math.PI, 0]} />
      <Chair position={[0.95, 0, 0.65]} rotation={[0, Math.PI + 0.7, 0]} />

      {/* Floating name tag */}
      <Float speed={2} rotationIntensity={0} floatIntensity={0.4}>
        <Billboard position={[0, 2.4, 0]}>
          <Text
            fontSize={isBidding ? 0.65 : 0.45}
            color={isBidding ? '#ffffff' : color}
            fontWeight="900"
            outlineColor="#000"
            outlineWidth={0.04}
          >
            {isBidding ? `🔥 ${name}` : name}
          </Text>
        </Billboard>
      </Float>
    </group>
  );
}

/* =========================================================
   🎙️ STAGE — elevated platform, side stairs, podium, backdrop screen
   ========================================================= */
function Stage({ currentPlayer, currentBid }) {
  const stairSteps = 5;

  return (
    <group position={[0, 0, -8]}>
      {/* Elevated platform */}
      <mesh position={[0, 0.5, 0]}>
        <boxGeometry args={[9, 1, 5]} />
        <meshStandardMaterial color="#15171a" roughness={0.6} metalness={0.2} />
      </mesh>
      {/* Glowing platform edge */}
      <mesh position={[0, 1.01, 0]}>
        <boxGeometry args={[9.05, 0.02, 5.05]} />
        <meshStandardMaterial color="#1f8fe0" emissive="#1f8fe0" emissiveIntensity={2} />
      </mesh>

      {/* Stairs on both sides */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 4.6, 0, 2]}>
          {Array.from({ length: stairSteps }).map((_, i) => (
            <mesh key={i} position={[0, (i + 1) * 0.1, -i * 0.35]}>
              <boxGeometry args={[1.1, 0.1 * (i + 1), 0.35]} />
              <meshStandardMaterial color="#222" roughness={0.7} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Auctioneer podium */}
      <group position={[0, 1, 1.2]}>
        <RoundedBox args={[2.2, 1.1, 0.8]} position={[0, 0.55, 0]} radius={0.08}>
          <meshStandardMaterial color="#23303d" metalness={0.5} roughness={0.25} />
        </RoundedBox>
        <mesh position={[0, 1.11, 0]}>
          <boxGeometry args={[2.2, 0.02, 0.8]} />
          <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.2} />
        </mesh>
        <Laptop position={[0, 1.12, 0.1]} rotation={[0, Math.PI, 0]} />
      </group>

      {/* Backdrop screen */}
      <group position={[0, 4.6, -2.2]}>
        <mesh>
          <boxGeometry args={[10.5, 5.6, 0.3]} />
          <meshStandardMaterial color="#050505" />
        </mesh>
        <mesh position={[0, 0, 0.18]}>
          <planeGeometry args={[10, 5.1]} />
          <meshBasicMaterial color="#06080a" />
        </mesh>
        <Text position={[0, 2, 0.2]} fontSize={0.5} color="#f1c40f" fontWeight="bold">
          IPL MEGA AUCTION
        </Text>
        <Text position={[0, 0.4, 0.2]} fontSize={1.1} color="#ffffff" fontWeight="900">
          {currentPlayer}
        </Text>
        <Text position={[0, -1.4, 0.2]} fontSize={0.9} color="#1f8fe0" fontWeight="bold">
          {`CURRENT BID: ₹${currentBid} CR`}
        </Text>
      </group>

      {/* Stage spotlight beams (visual cones) */}
      {[-3, 0, 3].map((px) => (
        <mesh key={px} position={[px, 6, 1]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[1.4, 5, 16, 1, true]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.045} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* =========================================================
   🏟️ ROOM SHELL — sunken pit floor + back wall
   ========================================================= */
function RoomShell() {
  return (
    <group>
      {/* Upper ground level */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <ringGeometry args={[9.5, 40, 64]} />
        <meshStandardMaterial color="#1c1f23" roughness={0.85} />
      </mesh>
      {/* Sunken pit floor (slightly lower, where tables sit) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <circleGeometry args={[9.6, 64]} />
        <meshStandardMaterial color="#0c0e10" roughness={0.7} />
      </mesh>
      {/* Pit wall ring */}
      <mesh position={[0, -0.025, 0]}>
        <cylinderGeometry args={[9.55, 9.55, 0.05, 64, 1, true]} />
        <meshStandardMaterial color="#1f8fe0" emissive="#1f8fe0" emissiveIntensity={0.8} side={2} />
      </mesh>
      {/* Back wall */}
      <mesh position={[0, 12, -20]}>
        <planeGeometry args={[120, 50]} />
        <meshStandardMaterial color="#020304" />
      </mesh>
    </group>
  );
}

/* =========================================================
   🏛️ MASTER ROOM
   ========================================================= */
export default function AuctionRoom3D() {
  const [activeBidder, setActiveBidder] = useState(null);
  const [currentPlayer, setCurrentPlayer] = useState('JOS BUTTLER');
  const [currentBidAmount, setCurrentBidAmount] = useState('2.00');
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    socket.on('connect', () => setIsConnected(true));
    socket.on('disconnect', () => setIsConnected(false));

    socket.on('bidUpdated', (data) => {
      if (data) {
        setActiveBidder(data.currentBidder);
        setCurrentBidAmount(data.currentBid);
      }
    });

    socket.on('newPlayer', (player) => {
      if (player) {
        setCurrentPlayer(player.name);
        setActiveBidder(null);
        setCurrentBidAmount((Number(player.basePrice) / 100).toFixed(2));
      }
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('bidUpdated');
      socket.off('newPlayer');
    };
  }, []);

  return (
    <div style={{ height: '100vh', width: '100vw', background: '#020203', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', top: 20, left: 20, color: 'white', zIndex: 10, fontFamily: 'sans-serif' }}>
        <h2 style={{ margin: 0, textTransform: 'uppercase', letterSpacing: 2 }}>Spectator 3D Engine</h2>
        <p style={{ color: isConnected ? '#00e5ff' : '#ff4757', margin: '5px 0', fontWeight: 'bold' }}>
          Live WebSockets Connected: {isConnected ? '🟢' : '🔴'}
        </p>
      </div>

      <Canvas camera={{ position: [0, 11, 19], fov: 48 }} shadows>
        <ambientLight intensity={0.35} />
        <directionalLight position={[0, 25, 10]} intensity={1.1} castShadow />
        <spotLight position={[0, 18, -6]} angle={0.45} penumbra={0.6} intensity={6} color="#ffffff" castShadow />
        <pointLight position={[0, 4, 5]} intensity={1.5} color="#1f8fe0" />

        <RoomShell />
        <Stage currentPlayer={currentPlayer} currentBid={currentBidAmount} />

        {teams.map((team, index) => (
          <FranchiseTable
            key={team}
            name={team}
            index={index}
            total={teams.length}
            activeBidder={activeBidder}
          />
        ))}

        <OrbitControls
          enablePan={false}
          minDistance={9}
          maxDistance={35}
          minPolarAngle={0.3}
          maxPolarAngle={Math.PI / 2.1}
          target={[0, 2.5, -2]}
        />
      </Canvas>
    </div>
  );
}
