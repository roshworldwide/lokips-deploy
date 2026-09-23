import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles, Zap, Search } from 'lucide-react';

export function SearchLoadingAnimation() {
  return (
    <div className="flex flex-col items-center justify-center py-20">
      {/* Animated search icon with pulse effect */}
      <div className="relative mb-8">
        {/* Outer pulse rings */}
        <motion.div
          className="absolute inset-0 rounded-full bg-primary/20"
          animate={{
            scale: [1, 1.5, 1],
            opacity: [0.5, 0, 0.5],
          }}
          transition={{
            duration: 2,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          style={{ width: '120px', height: '120px', left: '-10px', top: '-10px' }}
        />
        
        <motion.div
          className="absolute inset-0 rounded-full bg-primary/30"
          animate={{
            scale: [1, 1.3, 1],
            opacity: [0.6, 0, 0.6],
          }}
          transition={{
            duration: 2,
            repeat: Infinity,
            ease: "easeInOut",
            delay: 0.3,
          }}
          style={{ width: '120px', height: '120px', left: '-10px', top: '-10px' }}
        />
        
        {/* Center icon container */}
        <motion.div
          className="relative bg-primary rounded-full p-6 shadow-lg"
          animate={{
            rotate: [0, 360],
          }}
          transition={{
            duration: 3,
            repeat: Infinity,
            ease: "linear",
          }}
        >
          <Search className="w-12 h-12 text-white" />
        </motion.div>
        
        {/* Floating sparkles */}
        <motion.div
          className="absolute -top-2 -right-2"
          animate={{
            y: [-5, 5, -5],
            rotate: [0, 180, 360],
          }}
          transition={{
            duration: 2,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        >
          <Sparkles className="w-6 h-6 text-primary" />
        </motion.div>
        
        <motion.div
          className="absolute -bottom-2 -left-2"
          animate={{
            y: [5, -5, 5],
            rotate: [360, 180, 0],
          }}
          transition={{
            duration: 2,
            repeat: Infinity,
            ease: "easeInOut",
            delay: 0.5,
          }}
        >
          <Zap className="w-6 h-6 text-primary" />
        </motion.div>
      </div>
      
      {/* Loading text with animated dots */}
      <motion.div
        className="text-center"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        <h3 className="text-xl font-bold text-foreground mb-2">
          Searching Web Network
        </h3>
        <div className="flex items-center justify-center gap-1 text-muted-foreground">
          <span>Finding the best tools for you</span>
          <motion.span
            animate={{ opacity: [0, 1, 0] }}
            transition={{ duration: 1.5, repeat: Infinity, delay: 0 }}
          >
            .
          </motion.span>
          <motion.span
            animate={{ opacity: [0, 1, 0] }}
            transition={{ duration: 1.5, repeat: Infinity, delay: 0.2 }}
          >
            .
          </motion.span>
          <motion.span
            animate={{ opacity: [0, 1, 0] }}
            transition={{ duration: 1.5, repeat: Infinity, delay: 0.4 }}
          >
            .
          </motion.span>
        </div>
      </motion.div>
      
      {/* Animated progress bar */}
      <div className="w-64 h-1 bg-muted rounded-full overflow-hidden mt-6">
        <motion.div
          className="h-full bg-gradient-to-r from-primary via-primary/60 to-primary"
          animate={{
            x: ['-100%', '100%'],
          }}
          transition={{
            duration: 1.5,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          style={{ width: '50%' }}
        />
      </div>
      
      {/* Skeleton cards preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full max-w-4xl mt-12">
        {[1, 2].map((i) => (
          <motion.div
            key={i}
            className="bg-card border border-border rounded-2xl p-6"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 + i * 0.1 }}
          >
            {/* Skeleton content */}
            <div className="flex gap-4">
              <motion.div
                className="w-16 h-16 bg-muted rounded-xl"
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 1.5, repeat: Infinity }}
              />
              <div className="flex-1 space-y-3">
                <motion.div
                  className="h-4 bg-muted rounded w-3/4"
                  animate={{ opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 1.5, repeat: Infinity, delay: 0.1 }}
                />
                <motion.div
                  className="h-3 bg-muted rounded w-1/2"
                  animate={{ opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 1.5, repeat: Infinity, delay: 0.2 }}
                />
                <motion.div
                  className="h-3 bg-muted rounded w-full"
                  animate={{ opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 1.5, repeat: Infinity, delay: 0.3 }}
                />
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
