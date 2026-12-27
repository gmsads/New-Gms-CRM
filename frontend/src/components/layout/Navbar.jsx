import { useEffect, useRef, useState } from 'react';
import { Menu, LogOut, Camera } from 'lucide-react';
import NotificationBell from './NotificationBell';
import DialpadButton from '../../modules/calls/DialpadButton';
import UserAvatar from '../common/UserAvatar';
import ProfilePhotoDialog from '../profile/ProfilePhotoDialog';
import { useAuth } from '../../context/AuthContext';
import { useCompanyProfile } from '../../context/CompanyProfileContext';
import { useNavigate, Link } from 'react-router-dom';
import { getRoleDashboardPath } from './Sidebar';

const ROLE_COLORS = {
  MD_CEO:           '#7A6FD0',
  CEO:              '#7A6FD0',
  COO:              '#2559A7',
  BRANCH_HEAD:      '#2559A7',
  ADMIN:            '#C42F2F',
  SALES_EXEC:       '#393185',
  SALES_MANAGER:    '#0369a1',
  FIELD_EXEC:       '#15803d',
  HR:               '#b45309',
  DESIGNER:         '#C2544A',
  OPERATION_EXEC:   '#0f766e',
  OPERATION_MANAGER:'#0e7490',
  PRODUCTION_EXEC:  '#f47230',
  PRODUCTION_MANAGER:'#c2410c',
  AGENT:            '#6d28d9',
  VENDOR:           '#92400e',
  IT:               '#373D52',
  ACCOUNTS:         '#be185d',
};

const Navbar = ({ onMenuClick }) => {
  const { user, logout } = useAuth();
  const { profile } = useCompanyProfile();
  const navigate = useNavigate();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);
  const profileArea = useRef(null);

  // Close the profile menu on a click/tap anywhere outside it, or on Escape.
  // (A backdrop div can't do this here: the header's blur makes fixed children cover only the header.)
  useEffect(() => {
    if (!showProfileMenu) return undefined;
    const onDown = (e) => { if (!profileArea.current?.contains(e.target)) setShowProfileMenu(false); };
    const onKey = (e) => { if (e.key === 'Escape') setShowProfileMenu(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [showProfileMenu]);

  const roleColor = ROLE_COLORS[user.role] || '#393185';

  const handleLogout = () => { 
    logout(); 
    navigate('/login'); 
  };

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-card/95 px-2 sm:px-4 md:px-6 backdrop-blur-sm sticky top-0 z-40">
      {/* Left */}
      <div className="flex items-center gap-1 sm:gap-3 flex-1 xl:flex-none overflow-hidden">
        <button onClick={onMenuClick} className="xl:hidden p-1.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-muted/50 transition-colors active:scale-95 shrink-0" aria-label="Open menu">
          <Menu className="w-5 h-5" />
        </button>
        <Link to={getRoleDashboardPath(user?.role)} className="xl:hidden flex items-center cursor-pointer ml-1 shrink-0">
          <img src={profile?.logoUrl || '/logo.png'} alt={profile?.companyName || 'CRM Logo'} className="h-8 sm:h-10 w-auto object-contain" />
        </Link>
      </div>

      {/* Right */}
      <div ref={profileArea} className="flex items-center gap-1 sm:gap-3 md:gap-4 relative shrink-0">
        {!['AGENT', 'VENDOR', 'CLIENT'].includes(user.role) && <DialpadButton />}
        <NotificationBell />

        <div className="w-[1px] h-5 bg-border hidden xl:block shrink-0" />

        {/* Profile: photo + name opens the profile menu */}
        <button
          type="button"
          onClick={() => setShowProfileMenu((v) => !v)}
          aria-label="Profile menu"
          aria-expanded={showProfileMenu}
          className="flex items-center gap-2 shrink-0 rounded-full xl:rounded-xl xl:pr-2 xl:pl-1 xl:py-1 hover:bg-muted/50 active:scale-95 transition ml-1"
        >
          <UserAvatar name={user.name} photo={user.profileImage} color={roleColor} size={34} />
          <span className="hidden xl:block text-left leading-tight max-w-[120px]">
            <span className="block text-[13px] font-semibold truncate">{user.name}</span>
            <span className="block text-[10px] font-bold uppercase tracking-[0.05em] truncate" style={{ color: roleColor }}>
              {user.role?.replace(/_/g, ' ')}
            </span>
          </span>
        </button>

        {/* Desktop Logout Button (hidden on mobile) */}
        <button
          onClick={handleLogout}
          title="Logout"
          className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:bg-muted/50 transition-colors bg-transparent cursor-pointer shrink-0"
        >
          <LogOut className="w-[13px] h-[13px]" /> Logout
        </button>

        {/* Profile menu */}
        {showProfileMenu && (
          <>
            <div role="menu" className="absolute top-full right-0 mt-2 w-72 max-w-[92vw] bg-white rounded-2xl shadow-xl border border-paper-200 p-2 flex flex-col z-[50] animate-in fade-in slide-in-from-top-2 duration-150">
              <div className="flex items-center gap-3 p-3">
                <button
                  type="button"
                  onClick={() => { setShowProfileMenu(false); setShowPhoto(true); }}
                  aria-label="Change profile photo"
                  className="relative shrink-0 rounded-full group"
                >
                  <UserAvatar name={user.name} photo={user.profileImage} color={roleColor} size={52} />
                  <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-full bg-ink-950 text-white ring-2 ring-white flex items-center justify-center group-hover:bg-ink-700">
                    <Camera className="h-3 w-3" />
                  </span>
                </button>
                <div className="flex flex-col min-w-0">
                  <span className="text-sm font-semibold text-ink-950 truncate">{user.name}</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider truncate" style={{ color: roleColor }}>{user.role?.replace(/_/g, ' ')}</span>
                  {(user.email || user.username) && <span className="text-xs text-paper-500 truncate">{user.email || user.username}</span>}
                </div>
              </div>
              <div className="h-px bg-paper-100 my-1" />
              <button
                type="button"
                role="menuitem"
                onClick={() => { setShowProfileMenu(false); setShowPhoto(true); }}
                className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-medium text-ink-900 hover:bg-paper-50"
              >
                <Camera className="w-4 h-4 text-paper-500" /> {user.profileImage ? 'Change profile photo' : 'Add profile photo'}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-medium text-stop-600 hover:bg-stop-50"
              >
                <LogOut className="w-4 h-4" /> Sign out
              </button>
            </div>
          </>
        )}
        {showPhoto && <ProfilePhotoDialog color={roleColor} onClose={() => setShowPhoto(false)} />}
      </div>
    </header>
  );
};

export default Navbar;
