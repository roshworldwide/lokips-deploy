import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { MOCK_USERS } from '@/lib/index';
import { apiErrorMessage } from '@/lib/apiClient';
import { fetchSuggestedUsers } from '@/lib/api/users';
import { completeOnboarding } from '@/lib/api/auth';

const TOPICS = [
  // Technology
  'AI & ML', 'Web Dev', 'Blockchain', 'Data Science',
  'Cybersecurity', 'Mobile Dev', 'Cloud & DevOps', 'Open Source',
  // Business & Finance
  'Business', 'Startups', 'Finance', 'Crypto & Trading',
  'Marketing', 'Entrepreneurship',
  // News & Current Affairs
  'News', 'Politics', 'World Affairs', 'Economy',
  // Science & Education
  'Science', 'Education', 'Space & Astronomy', 'Health',
  // Creative & Entertainment
  'Design', 'Art & Culture', 'Photography', 'Entertainment',
  'Music', 'Gaming',
  // Lifestyle
  'Sports & Fitness', 'Travel', 'Food & Cooking', 'Lifestyle', 'Fashion',
];

export default function Onboarding() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [followedUsers, setFollowedUsers] = useState<string[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<any[]>([]);


  useEffect(() => {
    // Redirect to auth page - onboarding is now embedded there
    navigate('/auth');
  }, [navigate]);

  const toggleTopic = (topic: string) => {
    if (selectedTopics.includes(topic)) {
      setSelectedTopics(selectedTopics.filter(t => t !== topic));
    } else {
      setSelectedTopics([...selectedTopics, topic]);
    }
  };

  const toggleFollow = (userId: string) => {
    if (followedUsers.includes(userId)) {
      setFollowedUsers(followedUsers.filter(id => id !== userId));
    } else {
      setFollowedUsers([...followedUsers, userId]);
    }
  };

  const handleNext = async () => {
    if (step === 1 && selectedTopics.length >= 3) {
      try {
        // Lokips' own accounts first for EVERY new signup, then accounts matched
        // to the topics just picked (client 2026-08-10). This used to call
        // searchUsers('a'), which returned whoever had an "a" in their name and
        // then filtered to relevanceScore > 0 — frequently leaving the step
        // empty and falling through to the MOCK_USERS placeholder.
        setSuggestedUsers(
          await fetchSuggestedUsers({ limit: 15, interests: selectedTopics, context: 'signup' }),
        );
      } catch (err) {
        console.warn('[onboarding] failed to fetch suggestions:', apiErrorMessage(err));
        setSuggestedUsers([]);
      }
      setStep(2);
    }
  };

  const handleFinish = async () => {
    if (followedUsers.length < 3) return;
    try {
      await completeOnboarding({ interests: selectedTopics, follow: followedUsers });
      window.dispatchEvent(new Event('lokips-user-ready'));
      navigate('/social');
    } catch (err) {
      console.error('[onboarding] failed to finish:', apiErrorMessage(err));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FFFFFF] p-4 text-[#0F1419]">
      <div className="bg-[#FFFFFF] border border-[#CFD9DE] rounded-2xl p-8 w-full max-w-[500px] shadow-sm">
        {step === 1 ? (
          <>
            <h1 className="text-2xl font-bold text-[#0F1419] mb-2">What are you interested in?</h1>
            <p className="text-[#536471] mb-6">Select topics to personalize your feed</p>
            
            <div className="flex flex-wrap gap-3 mb-8">
              {TOPICS.map(topic => (
                <button
                  key={topic}
                  onClick={() => toggleTopic(topic)}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-colors border ${
                    selectedTopics.includes(topic)
                      ? 'bg-primary border-primary text-primary-foreground'
                      : 'bg-transparent border-[#CFD9DE] text-[#0F1419] hover:border-[#1D9BF0]/50'
                  }`}
                >
                  {topic}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-[#536471]">
                {selectedTopics.length < 3 
                  ? `Select ${3 - selectedTopics.length} more` 
                  : `${selectedTopics.length} selected`}
              </span>
              <Button 
                onClick={handleNext} 
                disabled={selectedTopics.length < 3}
                className="rounded-full px-8 bg-primary text-primary-foreground hover:bg-primary/90 disabled:bg-muted disabled:text-muted-foreground"
              >
                Next →
              </Button>
            </div>
          </>
        ) : step === 2 ? (
          <>
            <h1 className="text-2xl font-bold text-[#0F1419] mb-2">Suggested accounts to follow</h1>
            <p className="text-[#536471] mb-6">Follow at least 3 accounts</p>
            
            <div className="space-y-4 mb-8 max-h-[400px] overflow-y-auto pr-2">
              {(suggestedUsers.length > 0 ? suggestedUsers : MOCK_USERS).map((user: any, idx: number, arr: any[]) => {
                const matchingInterests = user.interests?.filter((i: string) => selectedTopics.includes(i)) || [];
                // Lokips' own accounts come first for everyone; the rest are
                // matched to the topics picked on the previous step and get
                // their own heading.
                const firstRecommended =
                  user.suggestionReason && user.suggestionReason !== 'internal' &&
                  (idx === 0 || arr[idx - 1]?.suggestionReason === 'internal');
                return (
                <React.Fragment key={`g-${user.id}`}>
                {firstRecommended && (
                  <p className="text-sm font-semibold text-[#0F1419] pt-2">Recommended accounts</p>
                )}
                <div key={user.id} className="flex items-center justify-between p-3 rounded-xl border border-[#CFD9DE] bg-[#FFFFFF]">
                  <div className="flex items-center gap-3">
                    <Avatar>
                      <AvatarImage src={user.avatar} />
                      <AvatarFallback>{user.name.charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="font-bold text-sm text-[#0F1419]">{user.name}</div>
                      <div className="text-xs text-[#536471]">@{user.username}</div>
                      <div className="text-xs text-[#536471] mt-0.5 line-clamp-1">{user.bio}</div>
                      {matchingInterests.length > 0 && (
                        <div className="text-xs text-[#1D9BF0] mt-1">
                          ✨ Interested in {matchingInterests.join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                  <Button
                    variant={followedUsers.includes(user.id) ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => toggleFollow(user.id)}
                    className={`rounded-full ml-2 shrink-0 ${
                      followedUsers.includes(user.id)
                        ? 'bg-[#FFFFFF] text-[#0F1419] border border-[#CFD9DE]'
                        : 'bg-transparent text-[#1D9BF0] border border-[#1D9BF0] hover:bg-[#1D9BF0]/10'
                    }`}
                  >
                    {followedUsers.includes(user.id) ? 'Following' : 'Follow'}
                  </Button>
                </div>
                </React.Fragment>
                );
              })}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-[#536471]">
                {followedUsers.length < 3 
                  ? `Follow ${3 - followedUsers.length} more` 
                  : `${followedUsers.length} followed`}
              </span>
              <Button 
                onClick={handleFinish} 
                disabled={followedUsers.length < 3}
                className="rounded-full px-8 bg-[#1D9BF0] text-white hover:bg-[#1A8CD8] disabled:bg-[#EFF3F4] disabled:text-[#536471]"
              >
                Finish →
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}