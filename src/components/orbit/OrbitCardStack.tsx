import { useState, useRef, useCallback, useEffect } from 'react';
import { motion, useMotionValue, useTransform, animate, type PanInfo, AnimatePresence } from 'framer-motion';
import type { Verdict } from '../../lib/library';
import type { TasteSnapshot } from '../../lib/taste/types';
import { resolveOrbitSwipeDirection } from '../../lib/orbitSwipe';
import { useOrbitStore, type SwipeDirection } from '../../stores/orbitStore';
import OrbitCard from './OrbitCard';

interface OrbitCardStackProps {
  onSwipe: (direction: SwipeDirection, releasedAt: number) => void;
  onLongPress: () => void;
  onInfoPress?: () => void;
  onVerdict?: (verdict: Verdict) => void;
  verdictDisabled?: boolean;
  snapshot: TasteSnapshot;
  isTransitioning: boolean;
}

const LONG_PRESS_DURATION = 500; // ms
type TimeoutId = ReturnType<typeof setTimeout>;

export default function OrbitCardStack({
  onSwipe,
  onLongPress,
  onInfoPress,
  onVerdict,
  verdictDisabled = false,
  snapshot,
  isTransitioning,
}: OrbitCardStackProps) {
  const { currentMovie, history, historyIndex, edges } = useOrbitStore();
  
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  
  const [isDragging, setIsDragging] = useState(false);
  const [swipeHint, setSwipeHint] = useState<SwipeDirection | null>(null);
  const [cardVisible, setCardVisible] = useState(true);
  const longPressTimer = useRef<TimeoutId | null>(null);
  const dragStartTime = useRef<number>(0);
  
  // Calculate rotation based on drag
  const rotateX = useTransform(y, [-200, 200], [10, -10]);
  const rotateY = useTransform(x, [-200, 200], [-10, 10]);
  
  // Opacity hints for direction
  const leftHintOpacity = useTransform(x, [-100, 0], [1, 0]);
  const rightHintOpacity = useTransform(x, [0, 100], [0, 1]);
  const upHintOpacity = useTransform(y, [-100, 0], [1, 0]);
  const downHintOpacity = useTransform(y, [0, 100], [0, 1]);

  const currentNode = history[historyIndex];
  const isSaved = currentNode?.saved || false;

  const getSwipeDirection = (
    offsetX: number,
    offsetY: number,
    velocityX = 0,
    velocityY = 0,
  ): SwipeDirection | null =>
    resolveOrbitSwipeDirection(offsetX, offsetY, velocityX, velocityY);

  // Handle drag start
  const handleDragStart = useCallback(() => {
    setIsDragging(true);
    dragStartTime.current = Date.now();
    
    // Start long press timer
    longPressTimer.current = setTimeout(() => {
      if (isDragging) {
        onLongPress();
        // Provide feedback - subtle pulse animation
        animate(x, [0, -5, 5, -5, 5, 0], { duration: 0.3 });
      }
    }, LONG_PRESS_DURATION);
  }, [onLongPress, isDragging, x]);

  // Handle drag
  const handleDrag = useCallback((_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    // Cancel long press if user moves too much
    if (Math.abs(info.offset.x) > 20 || Math.abs(info.offset.y) > 20) {
      if (longPressTimer.current) {
        clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
      }
    }
    
    // Update swipe hint
    const direction = getSwipeDirection(info.offset.x, info.offset.y);
    setSwipeHint(direction);
  }, []);

  // Handle drag end
  const handleDragEnd = useCallback((_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    setIsDragging(false);
    setSwipeHint(null);
    
    // Clear long press timer
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    
    const direction = getSwipeDirection(
      info.offset.x,
      info.offset.y,
      info.velocity.x,
      info.velocity.y,
    );
    
    if (direction && !isTransitioning) {
      const releasedAt = performance.now();
      // Animate card off screen
      const exitX = direction === 'left' ? -window.innerWidth : direction === 'right' ? window.innerWidth : 0;
      const exitY = direction === 'up' ? -window.innerHeight : direction === 'down' ? window.innerHeight : 0;
      
      // Animate exit
      const exitAnimation = animate(x, exitX, { duration: 0.12 });
      const exitAnimationY = animate(y, exitY, { duration: 0.12 });
      
      // Wait for exit animation to complete, then trigger swipe
      Promise.all([exitAnimation, exitAnimationY]).then(() => {
        setCardVisible(false);
        x.set(0);
        y.set(0);
        onSwipe(direction, releasedAt);
      });
    } else {
      // Spring back to center
      animate(x, 0, { type: 'spring', stiffness: 500, damping: 30 });
      animate(y, 0, { type: 'spring', stiffness: 500, damping: 30 });
    }
  }, [isTransitioning, onSwipe, x, y]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (longPressTimer.current) {
        clearTimeout(longPressTimer.current);
      }
    };
  }, []);

  // Reset position and ensure card is visible when movie changes
  useEffect(() => {
    if (currentMovie) {
      x.set(0);
      y.set(0);
      setCardVisible(true);
    }
  }, [currentMovie?.id, x, y]);

  // If transition ends (e.g. failure or return), ensure card is visible
  useEffect(() => {
    if (!isTransitioning) {
      setCardVisible(true);
    }
  }, [isTransitioning]);

  if (!currentMovie) return null;

  return (
    <div className="relative h-full w-full overflow-hidden overscroll-none touch-none">
      {/* Direction hint overlays */}
      <motion.div
        className="absolute left-0 top-0 bottom-0 w-24 pointer-events-none"
        style={{
          opacity: leftHintOpacity,
          background: 'linear-gradient(to right, rgba(139, 92, 246, 0.3), transparent)',
        }}
      >
        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-purple-400 font-bold text-sm uppercase tracking-wider -rotate-90">
          Vibe
        </div>
      </motion.div>
      
      <motion.div
        className="absolute right-0 top-0 bottom-0 w-24 pointer-events-none"
        style={{
          opacity: rightHintOpacity,
          background: 'linear-gradient(to left, rgba(59, 130, 246, 0.3), transparent)',
        }}
      >
        <div className="absolute right-4 top-1/2 -translate-y-1/2 text-blue-400 font-bold text-sm uppercase tracking-wider rotate-90">
          Back
        </div>
      </motion.div>
      
      <motion.div
        className="absolute top-0 left-0 right-0 h-24 pointer-events-none"
        style={{
          opacity: upHintOpacity,
          background: 'linear-gradient(to bottom, rgba(245, 158, 11, 0.3), transparent)',
        }}
      >
        <div className="absolute top-4 left-1/2 -translate-x-1/2 text-amber-400 font-bold text-sm uppercase tracking-wider">
          Auteur
        </div>
      </motion.div>
      
      <motion.div
        className="absolute bottom-0 left-0 right-0 h-24 pointer-events-none"
        style={{
          opacity: downHintOpacity,
          background: 'linear-gradient(to top, rgba(236, 72, 153, 0.3), transparent)',
        }}
      >
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-pink-400 font-bold text-sm uppercase tracking-wider">
          Aesthetic
        </div>
      </motion.div>

      {/* Main card */}
      <AnimatePresence mode="wait">
        {cardVisible && (
          <motion.div
            key={currentMovie.id}
            data-testid="orbit-swipe-surface"
            className="absolute inset-0 cursor-grab touch-none overscroll-none active:cursor-grabbing"
            style={{
              x,
              y,
              rotateX,
              rotateY,
              transformPerspective: 1000,
              touchAction: 'none',
            }}
            drag={!isTransitioning}
            dragElastic={0.45}
            dragMomentum={false}
            dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
            onDragStart={handleDragStart}
            onDrag={handleDrag}
            onDragEnd={handleDragEnd}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.18 }}
          >
            <OrbitCard
              movie={currentMovie}
              isSaved={isSaved}
              snapshot={snapshot}
              connectionReason={historyIndex > 0 ? edges.find(e => e.toId === currentMovie.id)?.connectionReason : undefined}
              onInfoPress={onInfoPress}
              onVerdict={onVerdict}
              verdictDisabled={verdictDisabled}
              isActive={!isTransitioning}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Swipe direction indicator */}
      {swipeHint && (
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 pointer-events-none"
        >
          <div className={`
            px-6 py-3 rounded-full font-bold text-lg uppercase tracking-wider backdrop-blur-md
            ${swipeHint === 'left' ? 'bg-purple-500/80 text-white' : ''}
            ${swipeHint === 'right' ? 'bg-blue-500/80 text-white' : ''}
            ${swipeHint === 'up' ? 'bg-amber-500/80 text-white' : ''}
            ${swipeHint === 'down' ? 'bg-pink-500/80 text-white' : ''}
          `}>
            {swipeHint === 'left' && 'Vibe Match'}
            {swipeHint === 'right' && 'Go Back'}
            {swipeHint === 'up' && 'Auteur Match'}
            {swipeHint === 'down' && 'Aesthetic Match'}
          </div>
        </motion.div>
      )}
    </div>
  );
}

