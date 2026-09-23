import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle, X } from 'lucide-react';
import { ROUTE_PATHS } from '@/lib/index';

interface ToolPublishSuccessModalProps {
  show: boolean;
  toolName?: string;
  /** 'live' = Web Network, 'offline' = Private (Profile only). */
  listingType?: 'live' | 'offline';
  onClose: () => void;
}

export function ToolPublishSuccessModal({
  show,
  toolName = "your tool",
  listingType = 'live',
  onClose,
}: ToolPublishSuccessModalProps) {
  const navigate = useNavigate();
  const isPrivate = listingType === 'offline';

  useEffect(() => {
    if (show) {
      // Auto-redirect after 2 seconds — Private projects go to the user's profile.
      const timer = setTimeout(() => {
        navigate(isPrivate ? ROUTE_PATHS.PROFILE : ROUTE_PATHS.AI_NETWORK);
      }, 2000);

      return () => clearTimeout(timer);
    }
  }, [show, navigate, isPrivate]);

  if (!show) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[10000] bg-primary/95 backdrop-blur-sm flex items-center justify-center"
    >
      {/* Close Button */}
      <button
        onClick={() => navigate(isPrivate ? ROUTE_PATHS.PROFILE : ROUTE_PATHS.AI_NETWORK)}
        className="absolute top-6 right-6 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
      >
        <X className="w-6 h-6 text-white" />
      </button>

      {/* Content */}
      <div className="flex flex-col items-center justify-center text-center px-4">
        {/* Animated Checkmark */}
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ 
            type: "spring", 
            stiffness: 200, 
            damping: 15,
            delay: 0.1 
          }}
          className="relative mb-8"
        >
          {/* Outer Ring Animation */}
          <motion.div
            className="absolute inset-0 rounded-full border-4 border-white/30"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1.5, opacity: 0 }}
            transition={{ 
              repeat: Infinity, 
              duration: 1.5,
              ease: "easeOut"
            }}
            style={{ width: '120px', height: '120px', left: '-10px', top: '-10px' }}
          />
          
          {/* Middle Ring Animation */}
          <motion.div
            className="absolute inset-0 rounded-full border-4 border-white/50"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1.3, opacity: 0 }}
            transition={{ 
              repeat: Infinity, 
              duration: 1.5,
              ease: "easeOut",
              delay: 0.3
            }}
            style={{ width: '120px', height: '120px', left: '-10px', top: '-10px' }}
          />

          {/* Checkmark Circle */}
          <motion.div
            initial={{ scale: 0, rotate: -180 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ 
              type: "spring", 
              stiffness: 200, 
              damping: 15,
              delay: 0.2 
            }}
            className="w-24 h-24 bg-white rounded-full flex items-center justify-center shadow-2xl"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.4, type: "spring", stiffness: 200 }}
            >
              <CheckCircle className="w-14 h-14 text-primary" strokeWidth={2.5} />
            </motion.div>
          </motion.div>
        </motion.div>

        {/* Success Text */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <h2 className="text-4xl md:text-5xl font-bold text-white mb-4">
            Published Successfully!
          </h2>
          <p className="text-xl md:text-2xl text-white/90 max-w-md">
            {isPrivate
              ? <>"{toolName}" published as Private</>
              : <>"{toolName}" is now live on Web Network</>}
          </p>
        </motion.div>

        {/* Redirecting Text */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8 }}
          className="text-white/70 mt-8 text-sm"
        >
          {isPrivate ? 'Redirecting to your profile…' : 'Redirecting to Web Network...'}
        </motion.p>
      </div>
    </motion.div>
  );
}
