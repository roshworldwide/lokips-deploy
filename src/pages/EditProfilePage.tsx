import { useNavigate } from 'react-router-dom';
import { EditProfile } from '@/components/EditProfile';
import { useAuth } from '@/hooks/useAuth';

export default function EditProfilePage() {
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();

  const handleBack = () => {
    // Replace edit-profile with profile in history so back-from-profile goes to social
    const username = (currentUser as any)?.username;
    if (username) {
      navigate(`/profile/${username}`, { replace: true });
    } else {
      navigate(-1);
    }
  };

  return <EditProfile onBack={handleBack} />;
}
