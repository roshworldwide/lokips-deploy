import React, { useState } from 'react';
import { UserAvatar } from '@/components/UserAvatar';
import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { User } from '@/lib/index';
import { cn } from '@/lib/utils';
import { SubscriptionBadge, normalizeTier, getUserSubscriptionTier } from '@/components/VerifiedBadge';

interface UserRecommendationCardProps {
  user: User;
}

export function UserRecommendationCard({ user }: UserRecommendationCardProps) {
  const navigate = useNavigate();
  const [isFollowing, setIsFollowing] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  const handleFollow = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsFollowing(!isFollowing);
    // TODO: Call API to follow/unfollow user
  };

  const handleCardClick = () => {
    navigate(`/profile/${user.username}`);
  };

  return (
    <div
      onClick={handleCardClick}
      className="flex items-start gap-3 p-4 hover:bg-muted/50 transition-colors cursor-pointer rounded-lg border border-border"
    >
      {/* Avatar */}
      <UserAvatar 
        name={user.name}
        imageUrl={user.avatar}
        size="md"
      />

      {/* User Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          {/* Display Name */}
          <span className="font-bold text-foreground truncate">
            {user.name}
          </span>

          {/* Verified Badge */}
          {user.isVerified && (
            <div className="flex-shrink-0 w-4 h-4 bg-blue-600 rounded-full flex items-center justify-center">
              <Check className="w-3 h-3 text-white" />
            </div>
          )}

          {(() => {
            const t = normalizeTier((user as any).subscriptionTier) ?? getUserSubscriptionTier((user as any).id ?? '');
            return t ? <SubscriptionBadge tier={t} size={12} /> : null;
          })()}

          {/* Handle */}
          <span className="text-muted-foreground text-sm truncate">
            @{user.username}
          </span>
        </div>

        {/* Bio */}
        {user.bio && (
          <p className="text-sm text-muted-foreground line-clamp-2">
            {user.bio}
          </p>
        )}
      </div>

      {/* Follow Button */}
      <button
        onClick={handleFollow}
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
        className={cn(
          "flex-shrink-0 px-4 py-1.5 rounded-full font-medium text-sm transition-all",
          isFollowing
            ? isHovering
              ? "bg-red-600/10 text-red-600 border border-red-600"
              : "bg-foreground text-background border border-foreground"
            : "bg-transparent text-foreground border border-border hover:bg-muted"
        )}
      >
        {isFollowing ? (isHovering ? 'Unfollow' : 'Following') : 'Follow'}
      </button>
    </div>
  );
}
