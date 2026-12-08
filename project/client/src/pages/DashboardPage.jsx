import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRight, ChartColumn, Clock, MapPin, Package, Sparkles } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { FadeIn, Stagger, StaggerItem } from '../components/motion'

const SHORTCUTS = [
  { to: '/items', icon: Package, title: 'Items', text: 'Search the catalogue and record movements' },
  { to: '/locations', icon: MapPin, title: 'Locations', text: 'Warehouses, shops and sites' },
]

const MotionLink = motion.create(Link)

// Placeholder until the dashboard module (goal 8) is built.
export default function DashboardPage() {
  const { user } = useAuth()
  return (
    <div className="space-y-6">
      <div className="animate-gradient relative overflow-hidden rounded-box bg-gradient-to-br from-primary via-secondary to-primary bg-[length:200%_200%] p-8 text-primary-content shadow-xl shadow-primary/20">
        <motion.div
          className="pointer-events-none absolute -top-16 -right-16 size-64 rounded-full bg-white/15 blur-2xl"
          animate={{ scale: [1, 1.25, 1], opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="pointer-events-none absolute right-10 bottom-6 text-white/20"
          animate={{ rotate: 360 }}
          transition={{ duration: 30, repeat: Infinity, ease: 'linear' }}
        >
          <Sparkles className="size-24" />
        </motion.div>
        <Stagger className="relative" step={0.08}>
          <StaggerItem as="p" className="text-sm text-primary-content/75">
            Signed in as {user.email}
          </StaggerItem>
          <StaggerItem as="h1" className="mt-1 text-3xl font-bold">
            Hello, {user.name.split(' ')[0]}{' '}
            <motion.span
              className="inline-block origin-[70%_70%]"
              animate={{ rotate: [0, 14, -8, 14, -4, 10, 0] }}
              transition={{ duration: 1.6, delay: 0.6, repeat: Infinity, repeatDelay: 4 }}
            >
              👋
            </motion.span>
          </StaggerItem>
          <StaggerItem as="p" className="mt-2 max-w-lg text-primary-content/85">
            {user.role === 'manager'
              ? 'You can manage the catalogue, locations and staff, and record any movement.'
              : 'You can record receipts, issues and transfers at your assigned locations.'}
          </StaggerItem>
        </Stagger>
      </div>

      {user.role === 'staff' && user.assignedLocations.length === 0 && (
        <FadeIn delay={0.1}>
          <div role="status" className="alert alert-warning alert-soft">
            <Clock className="size-5" />
            <div>
              <p className="font-semibold">Waiting for a location</p>
              <p className="text-sm">
                You can browse items and stock now. A manager needs to assign you to a location before you can record
                receipts, issues or transfers.
              </p>
            </div>
          </div>
        </FadeIn>
      )}

      <Stagger className="grid gap-4 sm:grid-cols-2" delay={0.15} step={0.1}>
        {SHORTCUTS.map(({ to, icon: Icon, title, text }) => (
          <StaggerItem key={to}>
            <MotionLink
              to={to}
              className="card group border border-base-300 bg-base-100 shadow-sm hover:border-primary/30 hover:shadow-xl hover:shadow-primary/10"
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            >
              <div className="card-body flex-row items-center gap-4 p-5">
                <div className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary transition-colors duration-300 group-hover:bg-primary group-hover:text-primary-content">
                  <Icon className="size-5" />
                </div>
                <div className="flex-1">
                  <h2 className="font-semibold">{title}</h2>
                  <p className="text-sm text-base-content/60">{text}</p>
                </div>
                <ArrowRight className="size-5 text-base-content/30 transition duration-300 group-hover:translate-x-1 group-hover:text-primary" />
              </div>
            </MotionLink>
          </StaggerItem>
        ))}
      </Stagger>

      <FadeIn delay={0.4}>
        <div className="flex items-center gap-3 rounded-box border border-dashed border-base-300 p-5 text-sm text-base-content/50">
          <ChartColumn className="size-5" />
          Stock totals, low-stock alerts and recent activity arrive with the dashboard module.
        </div>
      </FadeIn>
    </div>
  )
}
