import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ChevronRight, 
  ChevronLeft, 
  Check, 
  User, 
  Heart, 
  Sparkles,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { INTEREST_CATEGORIES, SUGGESTED_ACCOUNTS, usePostDistribution } from '@/contexts/PostDistributionContext';

interface UserOnboardingProps {
  isOpen: boolean;
  onComplete: () => void;
  userId: string;
}

export function UserOnboarding({ isOpen, onComplete, userId }: UserOnboardingProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [selectedFollows, setSelectedFollows] = useState<string[]>([]);
  const { initializeNewUser, getSuggestedAccounts } = usePostDistribution();

  const steps = [
    {
      title: "Welcome to Lokips!",
      subtitle: "Let's personalize your experience",
      component: "welcome"
    },
    {
      title: "What interests you?",
      subtitle: "Select topics you'd like to see in your feed",
      component: "interests"
    },
    {
      title: "Follow some accounts",
      subtitle: "Discover creators in your areas of interest",
      component: "follows"
    },
    {
      title: "You're all set!",
      subtitle: "Your personalized feed is ready",
      component: "complete"
    }
  ];

  const toggleInterest = (interest: string) => {
    setSelectedInterests(prev => 
      prev.includes(interest) 
        ? prev.filter(i => i !== interest)
        : [...prev, interest]
    );
  };

  const toggleFollow = (userId: string) => {
    setSelectedFollows(prev => 
      prev.includes(userId) 
        ? prev.filter(id => id !== userId)
        : [...prev, userId]
    );
  };

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(prev => prev + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setCurrentStep(prev => prev - 1);
    }
  };

  const handleComplete = () => {
    // Initialize user with selected interests and follows
    initializeNewUser(userId, selectedInterests, selectedFollows);
    onComplete();
  };

  const suggestedAccounts = getSuggestedAccounts(selectedInterests);

  const renderWelcome = () => (
    <div className="text-center space-y-6">
      <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
        <Sparkles className="w-10 h-10 text-primary" />
      </div>
      <div>
        <p className="text-muted-foreground">
          Discover AI tools, connect with innovators, and stay updated with the latest in technology.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-4 text-center">
        <div className="space-y-2">
          <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto">
            <User className="w-6 h-6 text-blue-600" />
          </div>
          <p className="text-sm font-medium">Connect</p>
        </div>
        <div className="space-y-2">
          <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto">
            <Heart className="w-6 h-6 text-green-600" />
          </div>
          <p className="text-sm font-medium">Discover</p>
        </div>
        <div className="space-y-2">
          <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6 text-purple-600" />
          </div>
          <p className="text-sm font-medium">Create</p>
        </div>
      </div>
    </div>
  );

  const renderInterests = () => (
    <div className="space-y-6">
      <div className="text-center">
        <p className="text-muted-foreground">
          Select at least 3 topics to personalize your feed
        </p>
      </div>
      
      <div className="grid grid-cols-2 gap-2 max-h-80 overflow-y-auto">
        {INTEREST_CATEGORIES.map((interest) => (
          <Button
            key={interest}
            variant={selectedInterests.includes(interest) ? "default" : "outline"}
            size="sm"
            onClick={() => toggleInterest(interest)}
            className="justify-start h-auto py-3 px-4"
            style={selectedInterests.includes(interest) ? {
              backgroundColor: '#1D9BF0',
              color: '#FFFFFF',
              borderColor: '#1D9BF0'
            } : undefined}
          >
            <div className="flex items-center gap-2">
              {selectedInterests.includes(interest) && (
                <Check className="w-4 h-4" />
              )}
              <span className="text-sm">{interest}</span>
            </div>
          </Button>
        ))}
      </div>
      
      <div className="text-center">
        <Badge variant="secondary">
          {selectedInterests.length} selected
        </Badge>
      </div>
    </div>
  );

  const renderFollows = () => (
    <div className="space-y-6">
      <div className="text-center">
        <p className="text-muted-foreground">
          Based on your interests, here are some accounts you might like
        </p>
      </div>
      
      <div className="space-y-3 max-h-80 overflow-y-auto">
        {suggestedAccounts.map((account) => (
          <div
            key={account.id}
            className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Avatar className="w-10 h-10">
                <AvatarImage src={`https://images.unsplash.com/photo-${1500000000000 + parseInt(account.id.slice(1)) * 1000}?w=100&h=100&fit=crop&crop=face`} />
                <AvatarFallback>{account.name[0]}</AvatarFallback>
              </Avatar>
              <div>
                <p className="font-medium">{account.name}</p>
                <p className="text-sm text-muted-foreground">@{account.username}</p>
                <Badge variant="outline" className="text-xs mt-1">
                  {account.category}
                </Badge>
              </div>
            </div>
            <Button
              variant={selectedFollows.includes(account.id) ? "default" : "outline"}
              size="sm"
              onClick={() => toggleFollow(account.id)}
            >
              {selectedFollows.includes(account.id) ? "Following" : "Follow"}
            </Button>
          </div>
        ))}
      </div>
      
      <div className="text-center space-y-3">
        <Badge variant="secondary">
          {selectedFollows.length} accounts selected
        </Badge>
        
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleNext}
            className="text-muted-foreground hover:text-foreground"
          >
            Skip for now
          </Button>
        </div>
      </div>
    </div>
  );

  const renderComplete = () => (
    <div className="text-center space-y-6">
      <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto">
        <Check className="w-10 h-10 text-green-600" />
      </div>
      <div>
        <p className="text-muted-foreground">
          Your personalized feed is ready with content tailored to your interests.
        </p>
      </div>
      <div className="bg-muted/50 rounded-lg p-4 space-y-2">
        <p className="font-medium">Your setup:</p>
        <p className="text-sm text-muted-foreground">
          {selectedInterests.length} interests • {selectedFollows.length} accounts followed
        </p>
        <div className="flex flex-wrap gap-1 justify-center">
          {selectedInterests.slice(0, 3).map(interest => (
            <Badge key={interest} variant="secondary" className="text-xs">
              {interest}
            </Badge>
          ))}
          {selectedInterests.length > 3 && (
            <Badge variant="secondary" className="text-xs">
              +{selectedInterests.length - 3} more
            </Badge>
          )}
        </div>
      </div>
    </div>
  );

  const renderStepContent = () => {
    switch (steps[currentStep].component) {
      case "welcome":
        return renderWelcome();
      case "interests":
        return renderInterests();
      case "follows":
        return renderFollows();
      case "complete":
        return renderComplete();
      default:
        return null;
    }
  };

  const canProceed = () => {
    switch (currentStep) {
      case 1: // Interests step
        return selectedInterests.length >= 3;
      case 2: // Follows step
        return true; // Allow skipping follows
      default:
        return true;
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center pb-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex space-x-2">
              {steps.map((_, index) => (
                <div
                  key={index}
                  className={`w-2 h-2 rounded-full transition-colors ${
                    index <= currentStep ? 'bg-primary' : 'bg-muted'
                  }`}
                />
              ))}
            </div>
            <span className="text-sm text-muted-foreground">
              {currentStep + 1} of {steps.length}
            </span>
          </div>
          <CardTitle className="text-lg">{steps[currentStep].title}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {steps[currentStep].subtitle}
          </p>
        </CardHeader>
        
        <CardContent className="space-y-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3 }}
            >
              {renderStepContent()}
            </motion.div>
          </AnimatePresence>
          
          <div className="flex justify-between pt-4">
            <Button
              variant="outline"
              onClick={handleBack}
              disabled={currentStep === 0}
            >
              <ChevronLeft className="w-4 h-4 mr-1" />
              Back
            </Button>
            
            {currentStep === steps.length - 1 ? (
              <Button onClick={handleComplete}>
                Get Started
                <Sparkles className="w-4 h-4 ml-1" />
              </Button>
            ) : (
              <Button
                onClick={handleNext}
                disabled={!canProceed()}
              >
                {currentStep === 2 ? (
                  selectedFollows.length > 0 ? 'Continue' : 'Skip'
                ) : 'Next'}
                <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}