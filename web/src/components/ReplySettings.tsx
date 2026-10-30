import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Globe, 
  Users, 
  AtSign, 
  Shield, 
  Lock, 
  Check,
  X,
} from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { Button } from '@/components/ui/button';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { ReplyPermission, ReplySettings } from '@/hooks/useReplySystem';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageContext';

interface ReplySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSettings: ReplySettings;
  onSave: (newSettings: ReplySettings) => void;
  isCreating?: boolean; // true when creating post, false when editing
}

export function ReplySettingsModal({ 
  isOpen, 
  onClose, 
  currentSettings, 
  onSave,
  isCreating = false 
}: ReplySettingsModalProps) {
  const { t } = useLanguage();
  const [selectedPermission, setSelectedPermission] = useState<ReplyPermission>(
    currentSettings.permission
  );
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    
    try {
      const newSettings: ReplySettings = {
        permission: selectedPermission,
        canChange: currentSettings.canChange
      };
      
      await onSave(newSettings);
      onClose();
    } catch (error) {
      console.error('Error saving reply settings:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const replyOptions = [
    {
      value: 'everyone' as ReplyPermission,
      icon: Globe,
      title: t('compose.everyone', 'Everyone'),
      description: t('reply.opt_everyone_desc', 'Anyone can reply to your post'),
      color: 'text-green-500'
    },
    {
      value: 'following' as ReplyPermission,
      icon: Users,
      title: t('compose.people_you_follow', 'People you follow'),
      description: t('reply.opt_following_desc', 'Only accounts you follow can reply'),
      color: 'text-blue-500'
    },
    {
      value: 'mentioned' as ReplyPermission,
      icon: AtSign,
      title: t('compose.only_mentioned', 'Only people you mention'),
      description: t('reply.opt_mentioned_desc', 'Only users mentioned in your post can reply'),
      color: 'text-purple-500'
    },
    {
      value: 'verified' as ReplyPermission,
      icon: Shield,
      title: t('reply.opt_verified', 'Verified accounts only'),
      description: t('reply.opt_verified_desc', 'Only verified or premium accounts can reply'),
      color: 'text-yellow-500'
    }
  ];

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ReplyIcon className="w-5 h-5" />
            {t('compose.who_can_reply_q', 'Who can reply?')}
          </DialogTitle>
          <DialogDescription>
            {isCreating 
              ? t('reply.choose_who_new', 'Choose who can reply to your post. You can change this later.')
              : t('reply.choose_who_update', 'Update who can reply to this post.')
            }
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <RadioGroup
            value={selectedPermission}
            onValueChange={(value) => setSelectedPermission(value as ReplyPermission)}
            className="space-y-3"
          >
            {replyOptions.map((option) => {
              const Icon = option.icon;
              const isSelected = selectedPermission === option.value;
              
              return (
                <div key={option.value} className="relative">
                  <Label
                    htmlFor={option.value}
                    className={cn(
                      "flex items-start gap-3 p-4 rounded-lg border-2 cursor-pointer transition-all",
                      "hover:bg-muted/50",
                      isSelected 
                        ? "border-primary bg-primary/5" 
                        : "border-border"
                    )}
                  >
                    <RadioGroupItem
                      value={option.value}
                      id={option.value}
                      className="mt-1"
                    />
                    
                    <Icon className={cn("w-5 h-5 mt-0.5 flex-shrink-0", option.color)} />
                    
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm mb-1">
                        {option.title}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {option.description}
                      </div>
                    </div>
                    
                    {isSelected && (
                      <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="text-primary"
                      >
                        <Check className="w-4 h-4" />
                      </motion.div>
                    )}
                  </Label>
                </div>
              );
            })}
          </RadioGroup>

          {/* Warning for restrictive settings */}
          {selectedPermission !== 'everyone' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg"
            >
              <div className="flex gap-2">
                <Lock className="w-4 h-4 text-yellow-600 dark:text-yellow-400 mt-0.5 flex-shrink-0" />
                <div className="text-sm text-yellow-800 dark:text-yellow-200">
                  <div className="font-medium mb-1">{t('compose.limited_replies', 'Limited replies')}</div>
                  <div className="text-xs">
                    {t(
                      'reply.limited_warning',
                      'This setting will restrict who can participate in the conversation. You can change this anytime.',
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </div>

        <div className="flex gap-3 pt-4">
          <Button
            variant="outline"
            onClick={onClose}
            className="flex-1"
            disabled={isSaving}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            onClick={handleSave}
            className="flex-1"
            disabled={isSaving}
          >
            {isSaving ? (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              t('common.save', 'Save')
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Reply Permission Indicator Component
interface ReplyPermissionIndicatorProps {
  permission: ReplyPermission;
  onClick?: () => void;
  showText?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function ReplyPermissionIndicator({ 
  permission, 
  onClick, 
  showText = true,
  size = 'sm',
  className 
}: ReplyPermissionIndicatorProps) {
  const { t } = useLanguage();
  const getPermissionConfig = (perm: ReplyPermission) => {
    switch (perm) {
      case 'everyone':
        return {
          icon: Globe,
          text: t('reply.perm_everyone', 'Everyone can reply'),
          color: 'text-green-500',
          bgColor: 'bg-green-500/10'
        };
      case 'following':
        return {
          icon: Users,
          text: t('reply.perm_following', 'People you follow can reply'),
          color: 'text-blue-500',
          bgColor: 'bg-blue-500/10'
        };
      case 'mentioned':
        return {
          icon: AtSign,
          text: t('reply.perm_mentioned', 'Only mentioned people can reply'),
          color: 'text-purple-500',
          bgColor: 'bg-purple-500/10'
        };
      case 'verified':
        return {
          icon: Shield,
          text: t('reply.perm_verified', 'Only verified accounts can reply'),
          color: 'text-yellow-500',
          bgColor: 'bg-yellow-500/10'
        };
      default:
        return {
          icon: Lock,
          text: t('reply.perm_restricted', 'Replies restricted'),
          color: 'text-red-500',
          bgColor: 'bg-red-500/10'
        };
    }
  };

  const config = getPermissionConfig(permission);
  const Icon = config.icon;
  
  const iconSize = size === 'sm' ? 'w-3 h-3' : 'w-4 h-4';
  const textSize = size === 'sm' ? 'text-xs' : 'text-sm';

  if (onClick) {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={onClick}
        className={cn(
          "h-auto p-2 gap-2 hover:bg-muted",
          config.bgColor,
          className
        )}
      >
        <Icon className={cn(iconSize, config.color)} />
        {showText && (
          <span className={cn(textSize, "text-muted-foreground")}>
            {config.text}
          </span>
        )}
      </Button>
    );
  }

  return (
    <div className={cn(
      "inline-flex items-center gap-2 px-2 py-1 rounded-md",
      config.bgColor,
      className
    )}>
      <Icon className={cn(iconSize, config.color)} />
      {showText && (
        <span className={cn(textSize, "text-muted-foreground")}>
          {config.text}
        </span>
      )}
    </div>
  );
}