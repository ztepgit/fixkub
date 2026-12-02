// components/queue-board.tsx
"use client"

import { useState, useMemo } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"
import {
  Smartphone, Wrench, Clock, Plus, PackageCheck, MoreHorizontal, ClipboardList,
  XCircle, Trash2, RotateCcw, AlertCircle, Archive, Banknote, Barcode, Hash,
  Loader2, CheckCircle2, UserX, Phone, Search, ShieldCheck, CalendarClock, CreditCard,
  Image as ImageIcon, X, ZoomIn, CalendarDays // 🌟 เพิ่ม CalendarDays
} from "lucide-react"

import { ShopOwnerCreateQueue } from "@/components/shop-owner-create-queue"
import { QueueDetailDialog } from "@/components/queue-detail-dialog"
// 🌟 นำเข้า searchJobHistory เพื่อใช้ค้นหาข้ามกระดาน
import { updateQueueStatus, deleteQueuePermanently, emptyTrash, getTop50Jobs, searchJobHistory } from "@/actions/queue"
import { extractUploadDateFromUrl } from "@/lib/image-utils"
import { queryKeys } from "@/lib/query-keys"

// 🌟 Import Stores และ Hooks ตาม Architecture ใหม่
import { useJobStore } from "@/store/useJobStore" // เก็บเฉพาะ UI State
import { useShopStore } from "@/store/useShopStore" // ดึง shopId
import { useJobSync } from "@/hooks/useJobSync" // ตัวจัดการ Realtime
import { normalizeQueueRef } from "@/lib/parse-queue" // ฟังก์ชัน Normalize รหัสคิว
import { useEffect, useRef } from "react"



type CancelReason = "NO_SHOW" | "CUSTOMER_CANCEL" | "UNREPAIRABLE" | "NO_PARTS" | "UNCONTACTABLE"

type RepairJob = {
  id: string
  shopId: string
  jobRef: string | null
  customerName: string
  phone?: string
  deviceModel: string | null
  deviceColor?: string | null
  issue?: string | null
  serviceName?: string | null
  status: "PENDING" | "WAITING" | "PROCESSING" | "REPAIRED" | "CANCELLED" | "COMPLETED" | "ARCHIVED"
  timeElapsed?: string
  cancelReason?: CancelReason | null
  cancelledAt?: Date | string | null
  estimatedPrice?: number | null
  serialNumber?: string | null
  imei?: string | null
  phoneNumber?: string | null
  createdAt?: Date | string
  completedAt?: Date | string | null
  isInWarranty?: boolean
  warrantyArchivedAt?: Date | string | null
  warrantyUntil?: Date | string | null
  images?: string[]
  // 🌟 เพิ่ม Flag สำหรับ Optimistic UI
  _isOptimistic?: boolean
}

const COLUMNS = [
  { id: "PENDING", title: "ลูกค้าแจ้งซ่อม", color: "border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40", icon: ClipboardList, iconColor: "text-slate-500 dark:text-slate-400", badgeColor: "bg-slate-500 dark:bg-slate-600" },
  { id: "WAITING", title: "รอคิวซ่อม", color: "border-orange-200 bg-orange-50 dark:border-orange-900/50 dark:bg-orange-950/20", icon: Clock, iconColor: "text-orange-500 dark:text-orange-400", badgeColor: "bg-orange-500 dark:bg-orange-600" },
  { id: "PROCESSING", title: "กำลังแกะซ่อม", color: "border-blue-200 bg-blue-50 dark:border-blue-900/50 dark:bg-blue-950/20", icon: Wrench, iconColor: "text-blue-500 dark:text-blue-400", badgeColor: "bg-blue-500 dark:bg-blue-600" },
  { id: "REPAIRED", title: "ซ่อมเสร็จ / รอรับ", color: "border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/20", icon: PackageCheck, iconColor: "text-emerald-600 dark:text-emerald-500", badgeColor: "bg-emerald-500 dark:bg-emerald-600" },
]

const formatPhoneNumber = (phone?: string) => {
  if (!phone) return ""
  const cleaned = phone.replace(/\D/g, '')
  if (cleaned.length === 10) return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 6)}-${cleaned.slice(6)}`
  if (cleaned.length === 9) return `${cleaned.slice(0, 2)}-${cleaned.slice(2, 5)}-${cleaned.slice(5)}`
  return phone
}

const formatShortDate = (date?: Date | string) => {
  if (!date) return ""
  return new Date(date).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })
}

const formatFullDateTime = (date?: Date | string) => {
  if (!date) return ""
  return new Date(date).toLocaleString('th-TH', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  }) + ' น.'
}

export function QueueBoard() {
  const { toast } = useToast()
  const queryClient = useQueryClient()

  // ดึง shopId เพื่อใช้กับ QueryKey
  const shopId = useShopStore((state) => state.shop?.id || "")

  // 🌟 1. นำระบบ Realtime เข้ามาทำงาน (มันจะอัปเดต Cache อัตโนมัติ)
  useJobSync(shopId)

  // 🌟 2. ดึงข้อมูลผ่าน TanStack Query (Single Source of Truth)
  const { data: allJobs = [], isLoading } = useQuery({
    queryKey: queryKeys.queues.list(shopId),
    queryFn: async () => {
      const res = await getTop50Jobs(shopId);
      if (!res.success) throw new Error(res.error);
      return res.data as RepairJob[];
    },
    staleTime: 1000 * 60 * 5, // 5 นาที
    enabled: !!shopId,
  })

  // 🌟 3. จัดการ UI State ด้วย Zustand
  const {
    isCreateOpen, setCreateOpen,
    jobToView, setJobToView,
    jobToCancel, setJobToCancel,
    jobToDelete, setJobToDelete,
    jobToWarranty, setJobToWarranty,
    isArchiveOpen, setArchiveOpen,
    isTrashOpen, setTrashOpen,
    isWarrantyOpen, setWarrantyOpen,
    archiveSearchQuery, setArchiveSearch,
    trashSearchQuery, setTrashSearch,
    warrantySearch, setWarrantySearch
  } = useJobStore()

  // Local States สำหรับจัดการ UI ภายใน Component ย่อย
  const [cancelReason, setCancelReason] = useState<CancelReason | "">("")
  const [isConfirmEmptyOpen, setIsConfirmEmptyOpen] = useState(false)
  const [galleryJob, setGalleryJob] = useState<RepairJob | null>(null);
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);

  // 🌟 State สำหรับการค้นหาในกระดานหลัก
  const [boardSearchQuery, setBoardSearchQuery] = useState("")

  // 🌟 โครงสร้างติดตามสถานะการย้าย Column ราย Card
  type PendingTransition = {
    fromStatus: RepairJob["status"]
    toStatus: RepairJob["status"]
    serverConfirmed: boolean
    refetchSettled: boolean
  }

  const [pendingTransitions, setPendingTransitions] = useState<Record<string, PendingTransition>>({})
  const pendingTransitionsRef = useRef<Record<string, PendingTransition>>({})

  // อัปเดตทั้ง Ref (อ่านค่าล่าสุดได้ทันทีใน Async Callbacks) และ State (Trigger Re-render)
  const updatePendingTransitions = (
    updater: (prev: Record<string, PendingTransition>) => Record<string, PendingTransition>
  ) => {
    const next = updater(pendingTransitionsRef.current)
    pendingTransitionsRef.current = next
    setPendingTransitions(next)
  }

  // Helper ตรวจสอบว่า Card ใบนี้กำลังถูก Lock ระหว่างเปลี่ยนสถานะหรือไม่
  const isJobLocked = (job: RepairJob) => {
    return Boolean(pendingTransitions[job.id]) || Boolean(job._isOptimistic)
  }

  // 🌟 ตรวจสอบสถานะจริงใน allJobs เพื่อกันข้อมูลเก่าจาก Realtime/Refetch ทับ และปลด Lock เมื่อย้าย Column สำเร็จแล้วเท่านั้น
  useEffect(() => {
    const entries = Object.entries(pendingTransitionsRef.current)
    if (entries.length === 0) return

    const qKey = queryKeys.queues.list(shopId)
    const staleJobsToRepair = new Map<string, RepairJob["status"]>()
    const jobIdsToUnlock: string[] = []

    for (const [jobId, transition] of entries) {
      const currentJob = allJobs.find((j) => j.id === jobId)

      // 1. ป้องกัน Realtime หรือ Refetch เก่าส่ง fromStatus กลับมาทับหลัง Server ยืนยัน toStatus ไปแล้ว
      if (transition.serverConfirmed && currentJob && currentJob.status === transition.fromStatus) {
        staleJobsToRepair.set(jobId, transition.toStatus)
        continue
      }

      // 2. ปลด Lock เฉพาะเมื่อ Server ยืนยัน + Refetch เสร็จสิ้น + Card ย้ายออกจาก Column เดิม (status === toStatus) แล้ว
      const hasMovedOutOfOldColumn =
        !currentJob ||
        (currentJob.status !== transition.fromStatus && currentJob.status === transition.toStatus)

      if (transition.serverConfirmed && transition.refetchSettled && hasMovedOutOfOldColumn) {
        jobIdsToUnlock.push(jobId)
      }
    }

    if (staleJobsToRepair.size > 0) {
      queryClient.setQueryData(qKey, (old: RepairJob[] | undefined) => {
        if (!old) return []
        return old.map((job) => {
          const confirmedStatus = staleJobsToRepair.get(job.id)
          return confirmedStatus
            ? { ...job, status: confirmedStatus, _isOptimistic: false }
            : job
        })
      })
    }

    if (jobIdsToUnlock.length > 0) {
      updatePendingTransitions((prev) => {
        const next = { ...prev }
        for (const id of jobIdsToUnlock) {
          delete next[id]
        }
        return next
      })
    }
  }, [allJobs, pendingTransitions, queryClient, shopId])

  // 🌟 State สำหรับ Global Search (ดึงจากฐานข้อมูลทั้งหมด)
  const [isSearchSheetOpen, setIsSearchSheetOpen] = useState(false)
  const [globalSearchQuery, setGlobalSearchQuery] = useState("")
  const [isGlobalSearching, setIsGlobalSearching] = useState(false)
  const [globalSearchResults, setGlobalSearchResults] = useState<RepairJob[] | null>(null)

  // ฟังก์ชันดำเนินการค้นหางานทั้งหมด
  const handleGlobalSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!globalSearchQuery.trim()) return

    setIsGlobalSearching(true)
    setGlobalSearchResults(null)

    try {
      const keyword = normalizeQueueRef(globalSearchQuery)
      const res = await searchJobHistory(shopId, keyword, 1, 50)

      if (res.success && res.data && res.data.jobs.length > 0) {
        setGlobalSearchResults(res.data.jobs as RepairJob[])
        toast({
          title: "✅ พบข้อมูล",
          description: `พบประวัติงานซ่อม ${res.data.jobs.length} รายการ`,
        })
      } else {
        setGlobalSearchResults([])
        toast({
          title: "❌ ไม่พบข้อมูล",
          description: "ไม่พบข้อมูลจากคำค้นหานี้",
          variant: "destructive",
        })
      }
    } catch (error) {
      toast({
        title: "เกิดข้อผิดพลาด",
        description: "ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง",
        variant: "destructive",
      })
    } finally {
      setIsGlobalSearching(false)
    }
  }

  // 🌟 4. Memoize Lists เพื่อลดภาระการ Render
  const activeJobs = useMemo(() => allJobs.filter((j) => !["CANCELLED", "COMPLETED", "ARCHIVED"].includes(j.status)), [allJobs])
  const trashedJobs = useMemo(() => allJobs.filter((j) => j.status === "CANCELLED"), [allJobs])
  const archivedJobs = useMemo(() => allJobs.filter((j) => j.status === "ARCHIVED"), [allJobs])
  const warrantyJobs = useMemo(() => allJobs.filter((j) => j.status === "COMPLETED" && j.isInWarranty), [allJobs])

  // 🌟 Filter คิวหลักสำหรับบอร์ดหน้าแรก
  const filteredActiveJobs = useMemo(() => activeJobs.filter((job) => {
    if (!boardSearchQuery) return true;
    const term = normalizeQueueRef(boardSearchQuery).toLowerCase();
    return (job.phoneNumber || job.phone || "").includes(term) ||
      (job.customerName || "").toLowerCase().includes(term) ||
      (job.deviceModel || "").toLowerCase().includes(term) ||
      (job.jobRef || "").toLowerCase().includes(term);
  }), [activeJobs, boardSearchQuery]);

  const filteredArchivedJobs = useMemo(() => archivedJobs.filter((job) => {
    if (!archiveSearchQuery) return true;
    const term = normalizeQueueRef(archiveSearchQuery).toLowerCase();
    return (job.phoneNumber || job.phone || "").includes(term) || (job.customerName || "").toLowerCase().includes(term) || (job.deviceModel || "").toLowerCase().includes(term) || (job.jobRef || "").toLowerCase().includes(term);
  }), [archivedJobs, archiveSearchQuery]);

  const filteredTrashedJobs = useMemo(() => trashedJobs.filter((job) => {
    if (!trashSearchQuery) return true;
    const term = normalizeQueueRef(trashSearchQuery).toLowerCase();
    return (job.phoneNumber || job.phone || "").includes(term) || (job.customerName || "").toLowerCase().includes(term) || (job.deviceModel || "").toLowerCase().includes(term) || (job.jobRef || "").toLowerCase().includes(term);
  }), [trashedJobs, trashSearchQuery]);

  const filteredWarrantyJobs = useMemo(() => warrantyJobs.filter((job) => {
    if (!warrantySearch) return true;
    const term = normalizeQueueRef(warrantySearch).toLowerCase();
    return (job.customerName || "").toLowerCase().includes(term) || (job.phone || job.phoneNumber || "").toLowerCase().includes(term) || (job.deviceModel || "").toLowerCase().includes(term) || (job.jobRef || "").toLowerCase().includes(term);
  }).sort((a, b) => new Date(b.warrantyArchivedAt || 0).getTime() - new Date(a.warrantyArchivedAt || 0).getTime()), [warrantyJobs, warrantySearch]);

  // 🌟 ฟังก์ชันหาข้อมูลข้าม Store ให้เปิดดูรายละเอียดการ์ดที่เจอจาก Global Search ได้
  const findJobAcrossStores = (id: string | null) => {
    if (!id) return null;
    let job = allJobs.find(j => j.id === id);
    if (!job && globalSearchResults) {
      job = globalSearchResults.find(j => j.id === id);
    }
    return job || null;
  }

  const jobToViewData = useMemo(() => findJobAcrossStores(jobToView), [allJobs, globalSearchResults, jobToView]);
  const jobToCancelData = useMemo(() => findJobAcrossStores(jobToCancel), [allJobs, globalSearchResults, jobToCancel]);
  const jobToDeleteData = useMemo(() => findJobAcrossStores(jobToDelete), [allJobs, globalSearchResults, jobToDelete]);
  const jobToWarrantyData = useMemo(() => findJobAcrossStores(jobToWarranty), [allJobs, globalSearchResults, jobToWarranty]);

  // 🌟 5. Server-first UI Update (Per-Card Lock & Per-Job Rollback)
  const updateJobMutation = useMutation({
    mutationFn: async ({
      id,
      status,
      data,
    }: {
      id: string
      status: RepairJob["status"]
      data?: any
    }) => {
      const res = await updateQueueStatus(id, status, data)
      if (!res.success) throw new Error(res.error || "Update failed")
      return res.data
    },
    onMutate: async (updatedJob) => {
      const qKey = queryKeys.queues.list(shopId)

      // Cancel query ที่กำลังวิ่งอยู่เพื่อลดโอกาสที่ข้อมูลเก่าจะวิ่งสวนกลับมา
      await queryClient.cancelQueries({ queryKey: qKey })

      const currentJobs = queryClient.getQueryData<RepairJob[]>(qKey)
      const previousJob = currentJobs?.find((j) => j.id === updatedJob.id)

      // บันทึก Transition เฉพาะกรณีเปลี่ยนสถานะ (ไม่ล็อกค้างกรณีแก้ไขรายละเอียดใน QueueDetailDialog)
      if (previousJob && previousJob.status !== updatedJob.status) {
        updatePendingTransitions((prev) => ({
          ...prev,
          [updatedJob.id]: {
            fromStatus: previousJob.status,
            toStatus: updatedJob.status,
            serverConfirmed: false,
            refetchSettled: false,
          },
        }))
      }

      // ใส่ป้าย _isOptimistic เฉพาะใบที่ถูกกด โดยไม่ย้าย status ใน Cache ก่อน Server ยืนยัน
      queryClient.setQueryData(qKey, (old: RepairJob[] | undefined) => {
        if (!old) return []
        return old.map((job) =>
          job.id === updatedJob.id
            ? { ...job, _isOptimistic: true }
            : job
        )
      })

      return { previousJob, fromStatus: previousJob?.status, qKey }
    },
    onSuccess: (serverData, variables) => {
      const qKey = queryKeys.queues.list(shopId)

      // 1. ยืนยันว่า Server บันทึกสำเร็จแล้ว (แต่ยังไม่ปลด Lock จนกว่า Refetch จะเสร็จและ Card ย้าย Column)
      if (pendingTransitionsRef.current[variables.id]) {
        updatePendingTransitions((prev) => {
          const current = prev[variables.id]
          if (!current) return prev
          return {
            ...prev,
            [variables.id]: {
              ...current,
              serverConfirmed: true,
            },
          }
        })
      }

      // 2. อัปเดตเฉพาะ Job ID นี้ใน Cache ด้วยข้อมูลจาก Server เพื่อให้ Card ย้ายไป Column ใหม่ทันที
      queryClient.setQueryData(qKey, (old: RepairJob[] | undefined) => {
        if (!old) return []
        return old.map((job) => {
          if (job.id !== variables.id) return job
          const patch =
            serverData && typeof serverData === "object"
              ? (serverData as Partial<RepairJob>)
              : { status: variables.status }
          return {
            ...job,
            ...patch,
            _isOptimistic: false,
          }
        })
      })
    },
    onError: (err, variables, context) => {
      // 🌟 Rollback เฉพาะ Job ID ที่เกิด Error เท่านั้น ไม่เขียนทับ Card ใบอื่นที่กำลังทำงานพร้อมกัน
      if (context?.qKey) {
        queryClient.setQueryData(context.qKey, (old: RepairJob[] | undefined) => {
          if (!old) return []
          return old.map((job) => {
            if (job.id !== variables.id) return job
            if (context.previousJob) {
              return { ...context.previousJob, _isOptimistic: false }
            }
            return {
              ...job,
              ...(context.fromStatus ? { status: context.fromStatus } : {}),
              _isOptimistic: false,
            }
          })
        })
      }

      // ปลด Lock เฉพาะใบที่ Error เพื่อให้กดลองใหม่ได้ทันที
      if (pendingTransitionsRef.current[variables.id]) {
        updatePendingTransitions((prev) => {
          const next = { ...prev }
          delete next[variables.id]
          return next
        })
      }

      toast({
        title: "❌ เกิดข้อผิดพลาด",
        description: "บันทึกข้อมูลไม่สำเร็จ",
        variant: "destructive",
      })
    },
    onSettled: async (data, error, variables) => {
      // รอให้ Refetch ข้อมูล Queue เสร็จสมบูรณ์ก่อนอนุญาตให้ปลด Lock
      await queryClient.invalidateQueries({
        queryKey: queryKeys.queues.list(shopId),
      })

      queryClient.invalidateQueries({
        queryKey: queryKeys.reports.stats(shopId),
      })

      // ทำเครื่องหมายว่า Refetch รอบนี้เสร็จสิ้นแล้วสำหรับ Job ID นี้ (useEffect จะตรวจสอบและปลด Lock ต่อ)
      if (!error && pendingTransitionsRef.current[variables.id]) {
        updatePendingTransitions((prev) => {
          const current = prev[variables.id]
          if (!current) return prev
          return {
            ...prev,
            [variables.id]: {
              ...current,
              refetchSettled: true,
            },
          }
        })
      }
    },
  })

  // --- Functions ---
  const moveJob = (jobId: string, currentStatus: RepairJob["status"]) => {
    // ป้องกันการส่ง Mutation ซ้ำซ้อนหาก Job ใบนี้กำลังเปลี่ยนสถานะอยู่
    if (pendingTransitionsRef.current[jobId]) return

    const statusFlow: Partial<Record<RepairJob["status"], RepairJob["status"]>> = {
      PENDING: "WAITING",
      WAITING: "PROCESSING",
      PROCESSING: "REPAIRED",
      REPAIRED: "COMPLETED",
    }
    const nextStatus = statusFlow[currentStatus]
    if (!nextStatus) return

    const updateData: any = {}
    if (nextStatus === "COMPLETED") {
      const now = new Date()
      const warrantyUntil = new Date(now)
      warrantyUntil.setDate(warrantyUntil.getDate() + 30)

      updateData.completedAt = now.toISOString()
      updateData.isInWarranty = true
      updateData.warrantyArchivedAt = now.toISOString()
      updateData.warrantyUntil = warrantyUntil.toISOString()
      toast({ title: "✅ ปิดจ๊อบสำเร็จ", description: "ลูกค้ามารับเครื่องเรียบร้อยแล้ว" })
    }

    updateJobMutation.mutate({ id: jobId, status: nextStatus, data: updateData })
  }

  const confirmCancelJob = () => {
    if (!jobToCancelData || !cancelReason) return
    const updateData = { cancelReason: cancelReason as CancelReason, cancelledAt: new Date().toISOString() }

    updateJobMutation.mutate({ id: jobToCancelData.id, status: "CANCELLED", data: updateData })
    setJobToCancel(null)
    setCancelReason("")
    toast({ title: "🗑️ ยกเลิกงานเรียบร้อย", description: `ย้ายคิวไปที่ถังขยะแล้ว` })
  }

  const restoreJob = (jobId: string) => {
    const jobToRestore = trashedJobs.find((j) => j.id === jobId) || globalSearchResults?.find((j) => j.id === jobId)
    if (!jobToRestore) return

    const isUncontactable = jobToRestore.cancelReason === "UNCONTACTABLE"
    const targetStatus = isUncontactable ? "ARCHIVED" : "PENDING"
    const updateData = { cancelReason: null, cancelledAt: null }

    updateJobMutation.mutate({ id: jobId, status: targetStatus, data: updateData })
    toast({ title: "🔄 คืนค่างานสำเร็จ", description: isUncontactable ? "ถูกดึงกลับเข้าคลังแล้ว" : "กลับสู่กระดานคิวแล้ว" })
  }

  const handleMoveToArchive = (jobId: string) => {
    updateJobMutation.mutate({ id: jobId, status: "ARCHIVED" })
    toast({ title: "📦 ย้ายเครื่องเข้าคลัง", description: `รายการถูกย้ายไปยังคลังเครื่องค้างแล้ว` })
  }

  const unarchiveJob = (jobId: string) => {
    updateJobMutation.mutate({ id: jobId, status: "REPAIRED" })
    toast({ title: "🔄 ดึงกลับหน้ากระดาน", description: `รายการถูกดึงกลับมาที่ช่องรอรับแล้ว` })
  }

  const completeArchivedJob = (jobId: string) => {
    const now = new Date()
    const warrantyUntil = new Date(now)
    warrantyUntil.setDate(warrantyUntil.getDate() + 30)

    const updateData = {
      completedAt: now.toISOString(),
      isInWarranty: true,
      warrantyArchivedAt: now.toISOString(),
      warrantyUntil: warrantyUntil.toISOString()
    }

    updateJobMutation.mutate({ id: jobId, status: "COMPLETED", data: updateData })
    toast({ title: "✅ ปิดจ๊อบสำเร็จ", description: "ลูกค้ามารับเครื่องจากคลังเรียบร้อยแล้ว" })
  }

  const markAsUncontactable = (jobId: string) => {
    const updateData = { cancelReason: "UNCONTACTABLE", cancelledAt: new Date().toISOString() }
    updateJobMutation.mutate({ id: jobId, status: "CANCELLED", data: updateData })
    toast({ title: "❌ ส่งไปถังขยะ", description: `รายการถูกบันทึกว่าติดต่อไม่ได้` })
  }

  // --- Deletion Mutations ---
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await deleteQueuePermanently(shopId, id)
      if (!res.success) throw new Error(res.error || "ลบข้อมูลไม่สำเร็จ")
      return id
    },
    onSuccess: (id) => {
      // อัปเดต Cache เพื่อเตะออกจากจอทันทีโดยไม่ต้องรอ Refetch
      queryClient.setQueryData(queryKeys.queues.list(shopId), (old: RepairJob[]) => old?.filter(j => j.id !== id))
      toast({ title: "🗑️ ลบงานแล้ว" })
      setJobToDelete(null)
    },
    onError: (err: any) => {
      toast({ title: "❌ ลบข้อมูลล้มเหลว", description: err.message, variant: "destructive" })
      setJobToDelete(null)
    }
  })

  const emptyTrashMutation = useMutation({
    mutationFn: async () => {
      const res = await emptyTrash(shopId)
      if (!res.success) throw new Error(res.error)
      return res
    },
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.queues.list(shopId), (old: RepairJob[]) => old?.filter(j => j.status !== "CANCELLED"))
      toast({ title: "💥 ล้างถังขยะแล้ว" })
      setIsConfirmEmptyOpen(false)
    },
    onError: (err: any) => {
      toast({ title: "❌ เกิดข้อผิดพลาด", description: err.message, variant: "destructive" })
    }
  })

  const confirmDeletePermanently = () => {
    if (!jobToDeleteData) return
    deleteMutation.mutate(jobToDeleteData.id)
  }

  const confirmEmptyTrash = () => {
    emptyTrashMutation.mutate()
  }

  const translateStatus = (status: string) => {
    switch (status) {
      case "PENDING": return "รอยืนยัน"
      case "WAITING": return "รอคิวซ่อม"
      case "PROCESSING": return "กำลังซ่อม"
      case "REPAIRED": return "ซ่อมเสร็จแล้ว"
      default: return status
    }
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col min-h-screen md:min-h-0 md:h-[calc(100vh-8rem)]">

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-4 shrink-0">
          <div>
            <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">กระดานคิว</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">อัปเดตสถานะได้ง่ายๆ</p>
          </div>

          {/* 🌟 Search Bar สำหรับคิวหลัก */}
          <div className="w-full sm:max-w-xs md:max-w-sm relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
            <Input
              placeholder="ค้นหางานในกระดานหลัก (เบอร์โทร, รหัสคิว, ชื่อลูกค้า)"
              className="pl-9 h-9 border-slate-200 dark:bg-slate-900 dark:border-slate-800 focus-visible:ring-emerald-500"
              value={boardSearchQuery}
              onChange={(e) => setBoardSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex gap-2 w-full sm:w-auto">

            {/* 🌟 New Global Search Button & Sheet */}
            <Sheet open={isSearchSheetOpen} onOpenChange={setIsSearchSheetOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" className="flex-1 sm:flex-none text-blue-600 border-blue-200 hover:bg-blue-50 dark:text-blue-400 dark:border-blue-800 dark:hover:bg-blue-950">
                  <Search className="mr-2 h-4 w-4" /> ค้นหารวม
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-full sm:max-w-md md:max-w-lg lg:max-w-xl flex flex-col h-full bg-slate-50 dark:bg-slate-950 dark:border-slate-800 p-0 overflow-hidden">
                <div className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 p-6 text-center shrink-0">
                  <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-1">ค้นหาประวัติงานซ่อมทั้งหมด</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">กรอกเบอร์โทรศัพท์, รหัสคิว, หรือชื่อลูกค้า</p>

                  <form onSubmit={handleGlobalSearch} className="flex gap-2 mt-4">
                    <Input
                      placeholder="เช่น 0812345678, Q-XXXX, ชื่อเล่น"
                      value={globalSearchQuery}
                      onChange={(e) => setGlobalSearchQuery(e.target.value)}
                      className="flex-1 bg-white dark:bg-slate-900 h-12"
                    />
                    <Button type="submit" disabled={isGlobalSearching || !globalSearchQuery.trim()} className="bg-blue-600 hover:bg-blue-700 h-12 px-6">
                      {isGlobalSearching ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
                    </Button>
                  </form>
                </div>

                <div className="flex-1 overflow-y-auto px-4 pt-6 pb-12 space-y-6 custom-scrollbar">
                  {globalSearchResults?.length === 0 && (
                    <div className="text-center text-slate-400 mt-10">
                      <Search className="w-12 h-12 mx-auto mb-3 opacity-20" />
                      <p>ไม่พบรายการซ่อม</p>
                    </div>
                  )}

                  {globalSearchResults && globalSearchResults.map((job) => {
                    const statusFlow = ["PENDING", "WAITING", "PROCESSING", "REPAIRED", "COMPLETED"]
                    const currentStepIndex = statusFlow.indexOf(job.status)

                    // 🌟 Determine location
                    let locationText = "อยู่บนกระดานคิวหลัก"
                    let locationClass = "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-400 border-none"

                    if (job.status === "ARCHIVED") {
                      locationText = "อยู่ในคลังดอง"
                      locationClass = "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-400 border-none"
                    } else if (job.status === "CANCELLED") {
                      locationText = "อยู่ในถังขยะ"
                      locationClass = "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-400 border-none"
                    } else if (job.status === "COMPLETED" || job.isInWarranty) {
                      locationText = "อยู่ในคลังประกัน"
                      locationClass = "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-400 border-none"
                    }

                    return (
                      <Card key={job.id} className="border-slate-200 dark:border-slate-800 shadow-md overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-500">
                        <div className="bg-slate-800 p-5 text-white">
                          <div className="flex justify-between items-start mb-2">
                            <Badge variant="outline" className="bg-slate-700/50 text-slate-200 border-slate-600">
                              {job.jobRef || "รอรันเลขบิล"}
                            </Badge>

                            <Badge variant="outline" className={locationClass}>{locationText}</Badge>
                          </div>

                          <h3 className="text-xl font-bold flex items-center gap-2 mb-1 mt-3">
                            <Smartphone className="h-5 w-5 text-blue-400 shrink-0" />
                            <span className="truncate">
                              {job.deviceModel}
                              {job.deviceColor && (
                                <span className="text-blue-200 font-normal text-base ml-1.5">
                                  (สี{job.deviceColor.replace(/^สี/, '')})
                                </span>
                              )}
                            </span>
                          </h3>

                          <p className="text-slate-400 text-sm">บริการ: {job.serviceName || "ตรวจเช็คทั่วไป"}</p>
                          <p className="text-slate-400 text-sm truncate">ลูกค้า: {job.customerName} {job.phoneNumber && `(${formatPhoneNumber(job.phoneNumber)})`}</p>

                          <div className="mt-3 pt-3 border-t border-slate-700/50 flex items-center text-xs text-slate-400">
                            <CalendarDays className="w-3.5 h-3.5 mr-1.5 opacity-70" />
                            วันที่แจ้งซ่อม: {formatFullDateTime(job.createdAt)}
                          </div>
                        </div>

                        {job.status !== "CANCELLED" && job.status !== "ARCHIVED" && (
                          <CardContent className="p-6 dark:bg-slate-900">
                            <div className="relative border-l-2 border-slate-100 dark:border-slate-800 ml-4 space-y-8">
                              <div className="relative pl-6">
                                <div className={`absolute -left-[17px] top-1 h-8 w-8 rounded-full border-4 border-white dark:border-slate-900 flex items-center justify-center ${currentStepIndex >= 0 ? "bg-slate-500" : "bg-slate-200 dark:bg-slate-800"}`}>
                                  <ClipboardList className="h-3.5 w-3.5 text-white" />
                                </div>
                                <div>
                                  <h4 className={`font-bold flex items-center gap-1.5 ${currentStepIndex >= 0 ? "text-slate-800 dark:text-slate-200" : "text-slate-400"}`}>
                                    1. รับเรื่อง / รอคิวซ่อม
                                    {currentStepIndex >= 0 && <CheckCircle2 className="h-4 w-4 text-slate-500" />}
                                  </h4>
                                  <p className="text-xs text-slate-500 mt-1">ทางร้านรับเครื่องเข้าระบบแล้ว</p>
                                </div>
                              </div>

                              <div className="relative pl-6">
                                <div className={`absolute -left-[17px] top-1 h-8 w-8 rounded-full border-4 border-white dark:border-slate-900 flex items-center justify-center ${currentStepIndex >= 2 ? "bg-blue-500" : "bg-slate-200 dark:bg-slate-800"}`}>
                                  {currentStepIndex === 2 && <span className="absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-50 animate-ping"></span>}
                                  <Wrench className="h-3.5 w-3.5 text-white relative z-10" />
                                </div>
                                <div>
                                  <h4 className={`font-bold flex items-center gap-1.5 ${currentStepIndex >= 2 ? "text-blue-700 dark:text-blue-400" : "text-slate-400"}`}>
                                    2. ช่างกำลังดำเนินการซ่อม
                                    {currentStepIndex >= 2 && <CheckCircle2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
                                  </h4>
                                  <p className="text-xs text-slate-500 mt-1">กำลังแกะเครื่องและเปลี่ยนอะไหล่</p>
                                </div>
                              </div>

                              <div className="relative pl-6">
                                <div className={`absolute -left-[17px] top-1 h-8 w-8 rounded-full border-4 border-white dark:border-slate-900 flex items-center justify-center ${currentStepIndex >= 3 ? "bg-emerald-500" : "bg-slate-200 dark:bg-slate-800"}`}>
                                  {currentStepIndex === 3 && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-50 animate-ping"></span>}
                                  <PackageCheck className="h-3.5 w-3.5 text-white relative z-10" />
                                </div>
                                <div>
                                  <h4 className={`font-bold flex items-center gap-1.5 ${currentStepIndex >= 3 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"}`}>
                                    3. ซ่อมเสร็จเรียบร้อย!
                                    {currentStepIndex >= 3 && <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
                                  </h4>
                                  <p className="text-xs text-slate-500 mt-1">เครื่องพร้อมใช้งาน มารับได้เลยครับ</p>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        )}

                        {job.status === "ARCHIVED" && (
                          <CardContent className="p-6 text-center space-y-3 dark:bg-slate-900">
                            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/50">
                              <AlertCircle className="h-8 w-8 text-amber-600 dark:text-amber-400" />
                            </div>
                            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">เครื่องอยู่ในคลังดอง</h3>
                            <p className="text-sm text-slate-600 dark:text-slate-400">
                              เครื่องซ่อมเสร็จแล้ว แต่ลูกค้ายังไม่มารับ
                            </p>
                          </CardContent>
                        )}

                        {job.status === "CANCELLED" && (
                          <CardContent className="p-6 text-center space-y-3 border-t-4 border-rose-500 dark:bg-slate-900">
                            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-900/50">
                              <XCircle className="h-8 w-8 text-rose-600 dark:text-rose-400" />
                            </div>
                            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">รายการถูกยกเลิก</h3>
                            <div className="bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 p-3 rounded-lg text-sm inline-block">
                              สาเหตุ: {
                                job.cancelReason === "NO_SHOW" ? "ไม่นำเครื่องมาส่งตามนัด" :
                                  job.cancelReason === "UNREPAIRABLE" ? "ซ่อมไม่ได้/ไม่คุ้ม" :
                                    job.cancelReason === "NO_PARTS" ? "ไม่มีอะไหล่" :
                                      job.cancelReason === "CUSTOMER_CANCEL" ? "ลูกค้ายกเลิก" :
                                        job.cancelReason === "UNCONTACTABLE" ? "ติดต่อไม่ได้" :
                                          "ยกเลิกโดยร้าน"
                              }
                            </div>
                          </CardContent>
                        )}

                        <CardFooter className="p-4 bg-slate-50 dark:bg-slate-950 border-t dark:border-slate-800 flex gap-2">
                          <Button
                            variant="outline"
                            className="w-full flex-1"
                            onClick={() => {
                              setJobToView(job.id);
                              setIsSearchSheetOpen(false);
                            }}
                          >
                            <ClipboardList className="w-4 h-4 mr-2" /> ดูข้อมูลและราคาประเมิน
                          </Button>
                        </CardFooter>
                      </Card>
                    )
                  })}
                </div>
              </SheetContent>
            </Sheet>

            <Button
              variant="outline"
              onClick={() => setWarrantyOpen(true)}
              className="flex-1 sm:flex-none text-emerald-600 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:hover:bg-emerald-950"
            >
              <ShieldCheck className="mr-2 h-4 w-4" />
              คลังประกัน
              {warrantyJobs.length > 0 && (
                <Badge variant="secondary" className="ml-2 h-5 w-5 p-0 flex items-center justify-center rounded-full bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-400">
                  {warrantyJobs.length}
                </Badge>
              )}
            </Button>

            <Sheet open={isArchiveOpen} onOpenChange={setArchiveOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" className="flex-1 sm:flex-none text-slate-600 border-slate-300 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Archive className="mr-2 h-4 w-4 text-amber-500" /> คลังดอง
                  {archivedJobs.length > 0 && (
                    <Badge variant="secondary" className="ml-2 h-5 w-5 p-0 flex items-center justify-center rounded-full bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-900/50 dark:text-amber-400">
                      {archivedJobs.length}
                    </Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent className="w-full sm:max-w-md flex flex-col h-full bg-slate-50 dark:bg-slate-950 dark:border-slate-800">
                <SheetHeader className="shrink-0 px-2">
                  <SheetTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-500">
                    <Archive className="h-5 w-5" /> คลังดอง
                  </SheetTitle>
                  <SheetDescription className="dark:text-slate-400">
                    งานที่ซ่อมเสร็จแล้ว แต่ลูกค้ายังไม่มารับ
                  </SheetDescription>
                </SheetHeader>

                <div className="relative mt-4 shrink-0 mx-2">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    placeholder="ค้นหาเบอร์โทร, ชื่อ, รุ่นเครื่อง, หรือรหัสคิว..."
                    className="pl-9 h-9 text-sm border-amber-200 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 focus-visible:ring-amber-500 dark:focus-visible:ring-amber-600"
                    value={archiveSearchQuery}
                    onChange={(e) => setArchiveSearch(e.target.value)}
                  />
                </div>

                <div className="flex-1 overflow-y-auto mt-4 space-y-3 px-2 pb-6">
                  {filteredArchivedJobs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-40 text-slate-400 dark:text-slate-500 space-y-2">
                      <Search className="h-10 w-10 opacity-20" />
                      <p className="text-sm">{archiveSearchQuery ? "ไม่พบข้อมูลที่ค้นหา" : "ไม่มีรายการ"}</p>
                    </div>
                  ) : (
                    filteredArchivedJobs.map(job => (
                      <Card key={job.id} className="shadow-sm border-amber-200 bg-white dark:bg-slate-900 dark:border-amber-900/50">
                        <CardHeader className="p-3 pb-2">
                          <div className="flex justify-between items-start">
                            <div>
                              <Badge variant="outline" className="bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/30 dark:text-amber-500 dark:border-amber-900/50 mb-1">
                                {job.jobRef}
                              </Badge>
                              <CardTitle className="text-sm font-bold dark:text-slate-200">
                                {job.deviceModel} {job.deviceColor && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">(สี{job.deviceColor})</span>}
                              </CardTitle>
                            </div>

                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 cursor-help whitespace-nowrap mt-1">
                                  {formatShortDate(job.createdAt)}
                                </div>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{formatFullDateTime(job.createdAt)}</p>
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </CardHeader>
                        <CardContent className="p-3 pt-0 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                          <p><span className="font-semibold dark:text-slate-400">ลูกค้า:</span> {job.customerName} {(job.phoneNumber || job.phone) && <span className="text-slate-500 dark:text-slate-400">({formatPhoneNumber(job.phoneNumber || job.phone)})</span>}</p>
                          <p><span className="font-semibold dark:text-slate-400">บริการ:</span> {job.serviceName || "ทั่วไป"}</p>

                          {job.estimatedPrice && (
                            <p><span className="font-semibold dark:text-slate-400">ประเมิน:</span> <span className="text-blue-600 dark:text-blue-400 font-medium">฿{job.estimatedPrice.toLocaleString()}</span></p>
                          )}

                          {(job.serialNumber || job.imei) && (
                            <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5">
                              {job.serialNumber && <p className="flex items-center gap-1"><span className="font-semibold">S/N:</span> {job.serialNumber}</p>}
                              {job.imei && <p className="flex items-center gap-1"><span className="font-semibold">IMEI:</span> {job.imei}</p>}
                            </div>
                          )}
                        </CardContent>

                        <CardFooter className="p-3 pt-0 flex flex-col gap-2 border-t border-slate-50 dark:border-slate-800 mt-2">
                          <Button
                            className="w-full h-8 bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-emerald-700 dark:hover:bg-emerald-600"
                            onClick={() => completeArchivedJob(job.id)}
                            disabled={updateJobMutation.isPending}
                          >
                            <CheckCircle2 className="h-4 w-4 mr-2" /> ลูกค้ามารับเครื่อง (ปิดจ๊อบ)
                          </Button>
                          <div className="flex gap-2 w-full">
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 h-8 text-blue-600 border-blue-200 hover:bg-blue-50 dark:text-blue-400 dark:border-blue-900/50 dark:hover:bg-slate-800"
                              onClick={() => unarchiveJob(job.id)}
                              disabled={updateJobMutation.isPending}
                            >
                              <RotateCcw className="h-3 w-3 mr-1" /> ดึงกลับ
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 h-8 text-rose-600 border-rose-200 hover:bg-rose-50 dark:text-rose-400 dark:border-rose-900/50 dark:hover:bg-slate-800"
                              onClick={() => markAsUncontactable(job.id)}
                              disabled={updateJobMutation.isPending}
                            >
                              <UserX className="h-3 w-3 mr-1" /> ติดต่อไม่ได้
                            </Button>
                          </div>
                        </CardFooter>
                      </Card>
                    ))
                  )}
                </div>
              </SheetContent>
            </Sheet>



            {/* 🛡️ Warranty Sheet (คลังประกัน) */}
            <Sheet open={isWarrantyOpen} onOpenChange={setWarrantyOpen}>
              <SheetContent side="right" className="w-full sm:max-w-md md:max-w-lg lg:max-w-xl overflow-y-auto dark:bg-slate-900 flex flex-col p-0">
                <div className="p-6 pb-4 border-b dark:border-slate-800 bg-emerald-50/50 dark:bg-emerald-950/20 sticky top-0 z-10 backdrop-blur-md">
                  <SheetHeader className="text-left space-y-1">
                    <SheetTitle className="flex items-center gap-2 text-xl font-bold text-emerald-800 dark:text-emerald-400">
                      <ShieldCheck className="h-6 w-6" />
                      คลังประกัน (Warranty Archive)
                    </SheetTitle>
                    <SheetDescription className="text-slate-600 dark:text-slate-400">
                      งานที่ส่งมอบแล้วจะถูกเก็บไว้ที่นี่ 30 วัน เพื่อรองรับการเคลม หากต้องการซ่อมใหม่ โปรดสร้างงานใหม่ (ระบบจะลบอัตโนมัติเมื่อหมดอายุ)
                    </SheetDescription>
                  </SheetHeader>

                  <div className="relative mt-5">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      placeholder="ค้นหาชื่อ, เบอร์, รุ่น, รหัสคิว..."
                      value={warrantySearch}
                      onChange={(e) => setWarrantySearch(e.target.value)}
                      className="pl-9 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 focus-visible:ring-emerald-500 rounded-xl h-11"
                    />
                  </div>
                </div>

                <div className="p-6 flex-1 bg-slate-50/50 dark:bg-slate-900/50">
                  {filteredWarrantyJobs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center text-slate-400 h-64 gap-3">
                      <ShieldCheck className="h-12 w-12 opacity-20" />
                      <p>ไม่มีงานในคลังประกัน</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {filteredWarrantyJobs.map((job: RepairJob) => {
                        const daysLeft = job.warrantyUntil
                          ? Math.ceil((new Date(job.warrantyUntil).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
                          : 0;

                        const isExpiringSoon = daysLeft > 0 && daysLeft <= 7;
                        const isExpired = daysLeft <= 0;

                        return (
                          <Card key={job.id} className="border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden group hover:shadow-md transition-shadow dark:bg-slate-950">
                            <div className={`absolute top-0 left-0 w-1.5 h-full ${isExpired ? "bg-rose-500" : isExpiringSoon ? "bg-amber-500" : "bg-emerald-500"}`} />

                            <CardContent className="p-4 pl-5">
                              <div className="flex justify-between items-start mb-2">
                                <div className="flex flex-col gap-1">
                                  <Badge variant="outline" className="w-fit text-slate-500 bg-slate-50 font-mono text-[10px]">
                                    {job.jobRef}
                                  </Badge>
                                  <h4 className="font-bold text-slate-800 dark:text-slate-100 text-base">{job.customerName}</h4>
                                </div>

                                <Badge variant={isExpired ? "destructive" : "secondary"} className={`
                      ${isExpired ? "bg-rose-100 text-rose-700 hover:bg-rose-200 border-rose-200 dark:bg-rose-950/50 dark:text-rose-400" :
                                    isExpiringSoon ? "bg-amber-100 text-amber-700 hover:bg-amber-200 border-amber-200 dark:bg-amber-950/50 dark:text-amber-400" :
                                      "bg-emerald-100 text-emerald-700 hover:bg-emerald-200 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400"}
                    `}>
                                  {isExpired ? "หมดประกันแล้ว" : `ประกันเหลือ ${daysLeft} วัน`}
                                </Badge>
                              </div>

                              <div className="grid grid-cols-2 gap-y-2 mt-3 text-sm text-slate-600 dark:text-slate-400">
                                <div className="flex items-center gap-1.5"><Smartphone className="h-3.5 w-3.5" /> {job.deviceModel}</div>
                                <div className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" /> {job.phone || job.phoneNumber}</div>
                                <div className="flex items-center gap-1.5 col-span-2 text-indigo-600 dark:text-indigo-400 font-medium">
                                  <Wrench className="h-3.5 w-3.5" /> {job.serviceName || "ซ่อมทั่วไป"} - {job.issue}
                                </div>
                                <div className="flex items-center gap-1.5 col-span-2"><CreditCard className="h-3.5 w-3.5" /> ประเมินราคา: ฿{job.estimatedPrice || 0}</div>
                              </div>

                              {(job.serialNumber || job.imei) && (
                                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 text-xs text-slate-500 font-mono">
                                  {job.serialNumber && <div>S/N: {job.serialNumber}</div>}
                                  {job.imei && <div>IMEI: {job.imei}</div>}
                                </div>
                              )}

                              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center text-xs text-slate-500">
                                <div className="flex items-center gap-1.5">
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                  ปิดงานเมื่อ: {job.warrantyArchivedAt ? new Date(job.warrantyArchivedAt).toLocaleDateString("th-TH") : "-"}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <CalendarClock className="h-3.5 w-3.5" />
                                  หมดประกัน: {job.warrantyUntil ? new Date(job.warrantyUntil).toLocaleDateString("th-TH") : "-"}
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        )
                      })}
                    </div>
                  )}
                </div>
              </SheetContent>
            </Sheet>

            <Sheet open={isTrashOpen} onOpenChange={setTrashOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" className="flex-1 sm:flex-none text-slate-600 border-slate-300 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Trash2 className="mr-2 h-4 w-4 text-rose-500" /> ถังขยะ
                  {trashedJobs.length > 0 && (
                    <Badge variant="destructive" className="ml-2 h-5 w-5 p-0 flex items-center justify-center rounded-full dark:bg-rose-900 dark:text-white">
                      {trashedJobs.length}
                    </Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent className="w-full sm:max-w-md flex flex-col h-full bg-slate-50 dark:bg-slate-950 dark:border-slate-800">
                <SheetHeader className="shrink-0 px-2">
                  <SheetTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-500">
                    <Trash2 className="h-5 w-5" /> ถังขยะ (งานที่ถูกยกเลิก)
                  </SheetTitle>
                  <SheetDescription className="dark:text-slate-400">
                    งานในถังขยะจะถูกลบอัตโนมัติใน 30 วัน
                  </SheetDescription>
                </SheetHeader>

                <div className="relative mt-4 shrink-0 mx-2">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    placeholder="ค้นหาเบอร์โทร, ชื่อ, รุ่นเครื่อง, หรือรหัสคิว..."
                    className="pl-9 h-9 text-sm border-rose-200 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 focus-visible:ring-rose-500 dark:focus-visible:ring-rose-600"
                    value={trashSearchQuery}
                    onChange={(e) => setTrashSearch(e.target.value)}
                  />
                </div>

                <div className="flex-1 overflow-y-auto mt-4 space-y-3 px-2 pb-4">
                  {filteredTrashedJobs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-40 text-slate-400 dark:text-slate-500 space-y-2">
                      <Search className="h-10 w-10 opacity-20" />
                      <p className="text-sm">{trashSearchQuery ? "ไม่พบข้อมูลที่ค้นหา" : "ไม่มีงานในถังขยะ"}</p>
                    </div>
                  ) : (
                    filteredTrashedJobs.map((job: RepairJob) => (
                      <Card key={job.id} className="shadow-sm border-rose-100 bg-white dark:bg-slate-900 dark:border-rose-900/30">
                        <CardHeader className="p-3 pb-2">
                          <div className="flex justify-between items-start">
                            <div>
                              <Badge variant="outline" className="bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/30 dark:text-rose-500 dark:border-rose-900/50 mb-1">
                                {job.jobRef}
                              </Badge>
                              <CardTitle className="text-sm font-bold dark:text-slate-200">
                                {job.deviceModel} {job.deviceColor && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">(สี{job.deviceColor})</span>}
                              </CardTitle>
                            </div>

                            <div className="flex flex-col items-end gap-1.5">
                              <span className="text-xs font-medium text-rose-500 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-400 px-2 py-1 rounded">
                                {job.cancelReason === "NO_SHOW" && "ลูกค้าไม่มา"}
                                {job.cancelReason === "CUSTOMER_CANCEL" && "ลูกค้าไม่ซ่อมแล้ว"}
                                {job.cancelReason === "UNREPAIRABLE" && "ซ่อมไม่ได้"}
                                {job.cancelReason === "NO_PARTS" && "ไม่มีอะไหล่"}
                                {job.cancelReason === "UNCONTACTABLE" && "ติดต่อไม่ได้ / ทิ้งเครื่อง"}
                                {!job.cancelReason && "ยกเลิกงาน"}
                              </span>

                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="text-[10px] text-slate-400 dark:text-slate-500 cursor-help whitespace-nowrap">
                                    {formatShortDate(job.createdAt)}
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>{formatFullDateTime(job.createdAt)}</p>
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="p-3 pt-0 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                          <p><span className="font-semibold dark:text-slate-400">ลูกค้า:</span> {job.customerName} {(job.phoneNumber || job.phone) && <span className="text-slate-500 dark:text-slate-400">({formatPhoneNumber(job.phoneNumber || job.phone)})</span>}</p>
                          <p><span className="font-semibold dark:text-slate-400">บริการ:</span> {job.serviceName || "ทั่วไป"}</p>

                          {job.estimatedPrice && (
                            <p><span className="font-semibold dark:text-slate-400">ประเมิน:</span> <span className="text-blue-600 dark:text-blue-400 font-medium">฿{job.estimatedPrice.toLocaleString()}</span></p>
                          )}

                          {(job.serialNumber || job.imei) && (
                            <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5">
                              {job.serialNumber && <p className="flex items-center gap-1"><span className="font-semibold">S/N:</span> {job.serialNumber}</p>}
                              {job.imei && <p className="flex items-center gap-1"><span className="font-semibold">IMEI:</span> {job.imei}</p>}
                            </div>
                          )}
                        </CardContent>
                        <CardFooter className="p-3 pt-0 flex gap-2 border-t border-slate-50 dark:border-slate-800 mt-2">
                          <Button variant="outline" size="sm" className="flex-1 h-8 text-emerald-600 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-900/50 dark:hover:bg-slate-800" onClick={() => restoreJob(job.id)} disabled={updateJobMutation.isPending}>
                            <RotateCcw className="h-3 w-3 mr-1" /> คืนค่า
                          </Button>
                          <Button variant="outline" size="sm" className="flex-1 h-8 text-rose-600 border-rose-300 hover:bg-rose-50 hover:border-rose-400 dark:text-rose-400 dark:border-rose-900/60 dark:hover:bg-slate-800 dark:hover:text-rose-300" onClick={() => setJobToDelete(job.id)}>
                            ลบ
                          </Button>
                        </CardFooter>
                      </Card>
                    ))
                  )}
                </div>

                {trashedJobs.length > 0 && (
                  <div className="pt-4 border-t dark:border-slate-800 shrink-0 px-2 pb-4">
                    <Button variant="destructive" className="w-full dark:bg-rose-800 dark:hover:bg-rose-700" onClick={() => setIsConfirmEmptyOpen(true)}>
                      <AlertCircle className="mr-2 h-4 w-4" /> ล้างถังขยะทั้งหมด (Empty Bin)
                    </Button>
                  </div>
                )}
              </SheetContent>
            </Sheet>

            <Dialog open={isCreateOpen} onOpenChange={setCreateOpen}>
              <DialogTrigger asChild>
                <Button className="flex-1 sm:flex-none bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm dark:bg-emerald-700 dark:hover:bg-emerald-600">
                  <Plus className="mr-2 h-4 w-4" /> สร้างใบสั่งซ่อม
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[700px] p-0 border-none bg-transparent shadow-none">
                <DialogTitle className="sr-only">สร้างใบสั่งซ่อมใหม่</DialogTitle>
                <ShopOwnerCreateQueue
                  onCancel={() => setCreateOpen(false)}
                  onSuccess={() => {
                    setCreateOpen(false)
                    queryClient.invalidateQueries({ queryKey: queryKeys.queues.list(shopId) })
                  }}
                />
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="flex-1 overflow-x-hidden md:overflow-x-auto pb-4">
          {isLoading ? (
            <div className="flex h-[450px] w-full items-center justify-center text-slate-400 dark:text-slate-500 gap-3">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-500 dark:text-emerald-600" />
              <p>กำลังโหลดข้อมูลคิว...</p>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row gap-4 h-full md:items-start md:justify-center">
              {COLUMNS.map((col) => {
                // 🌟 เปลี่ยนมาใช้ filteredActiveJobs แทน activeJobs
                const columnJobs = filteredActiveJobs.filter((j: RepairJob) => j.status === col.id)
                const Icon = col.icon
                return (
                  <div key={col.id} className={`w-full md:w-[320px] md:shrink-0 rounded-xl border-2 flex flex-col h-[450px] md:h-full overflow-hidden ${col.color}`}>
                    <div className="p-3 border-b border-black/5 dark:border-white/5 bg-white/50 dark:bg-black/20 flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-2">
                        <Icon className={`h-5 w-5 ${col.iconColor}`} />
                        <h3 className="font-bold text-slate-700 dark:text-slate-200">{col.title}</h3>
                      </div>
                      <Badge variant="secondary" className="font-bold shadow-sm dark:bg-slate-800 dark:text-slate-300">
                        {columnJobs.length}
                      </Badge>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto p-3">
                      <div className="space-y-3 pb-2">
                        {columnJobs.length === 0 ? (
                          <div className="text-center p-4 py-8 text-sm text-slate-400 dark:text-slate-500 border-2 border-dashed border-slate-200 dark:border-slate-700/50 rounded-lg">
                            {boardSearchQuery ? "ไม่พบข้อมูลที่ค้นหา" : "ไม่มีงานในสถานะนี้"}
                          </div>
                        ) : (
                          columnJobs.map((job: RepairJob) => {
                            const locked = isJobLocked(job)

                            return (
                              <Card
                                key={job.id}
                                className={`shadow-sm border-slate-200 dark:border-slate-700 dark:bg-slate-900 hover:border-emerald-300 dark:hover:border-emerald-700/50 transition-all duration-300 cursor-default relative group ${locked ? "opacity-50 pointer-events-none select-none scale-[0.98]" : ""
                                  }`}
                              >
                                {locked && (
                                  <div className="absolute inset-0 z-10 flex items-center justify-center">
                                    <Loader2 className="w-8 h-8 text-slate-400 animate-spin" />
                                  </div>
                                )}

                                <CardHeader className="p-3 pb-2 flex flex-row items-start justify-between space-y-0">
                                  <div>
                                    <div className="flex items-center gap-2 mb-1">
                                      <Badge variant="outline" className={`text-white border-transparent ${col.badgeColor}`}>
                                        {job.jobRef}
                                      </Badge>

                                      {job.images && job.images.length > 0 && (
                                        <div
                                          className="flex items-center gap-1 text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-1.5 py-0.5 rounded cursor-pointer hover:bg-slate-200 transition-colors border border-slate-200 dark:border-slate-700"
                                          onClick={(e) => { e.stopPropagation(); setGalleryJob(job); }}
                                        >
                                          <ImageIcon className="w-3 h-3" />
                                          <span className="font-semibold">{job.images.length}</span>
                                        </div>
                                      )}
                                    </div>

                                    <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                                      <Smartphone className="h-4 w-4 text-emerald-600 dark:text-emerald-500 shrink-0" />
                                      <span className="truncate">
                                        {job.deviceModel} {job.deviceColor && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">(สี{job.deviceColor})</span>}
                                      </span>
                                    </CardTitle>
                                  </div>

                                  <DropdownMenu>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <div>
                                          <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" className="h-6 w-6 text-slate-400 dark:text-slate-500 -mr-2 -mt-2 opacity-100 group-hover:opacity-100 transition-opacity hover:bg-slate-100 dark:hover:bg-slate-800">
                                              <MoreHorizontal className="h-4 w-4" />
                                            </Button>
                                          </DropdownMenuTrigger>
                                        </div>
                                      </TooltipTrigger>
                                      <TooltipContent side="top">
                                        <p>เมนูช่วยเหลือ</p>
                                      </TooltipContent>
                                    </Tooltip>
                                    <DropdownMenuContent align="end" className="w-52 dark:bg-slate-900 dark:border-slate-800">
                                      <DropdownMenuItem className="cursor-pointer dark:text-slate-300 dark:focus:bg-slate-800" onClick={() => setJobToView(job.id)}>
                                        <ClipboardList className="mr-2 h-4 w-4 text-blue-600 dark:text-blue-400" />
                                        รายละเอียด / ประเมินราคา
                                      </DropdownMenuItem>

                                      {col.id !== "REPAIRED" ? (
                                        <DropdownMenuItem className="text-rose-600 dark:text-rose-400 focus:bg-rose-50 dark:focus:bg-rose-950/50 focus:text-rose-700 dark:focus:text-rose-300 cursor-pointer" onClick={() => setJobToCancel(job.id)}>
                                          <XCircle className="mr-2 h-4 w-4" />
                                          ยกเลิกงาน
                                        </DropdownMenuItem>
                                      ) : (
                                        <DropdownMenuItem className="text-amber-600 dark:text-amber-500 focus:bg-amber-50 dark:focus:bg-amber-950/50 focus:text-amber-700 dark:focus:text-amber-400 cursor-pointer" onClick={() => handleMoveToArchive(job.id)}>
                                          <Archive className="mr-2 h-4 w-4" />
                                          เก็บเข้าคลังดอง
                                        </DropdownMenuItem>
                                      )}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </CardHeader>

                                <CardContent className="p-3 pt-0 text-sm space-y-2">
                                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                                    <span className="font-medium truncate mr-2">
                                      {job.customerName} {(job.phoneNumber || job.phone) && <span className="text-xs text-slate-400 dark:text-slate-500 font-normal">({formatPhoneNumber(job.phoneNumber || job.phone)})</span>}
                                    </span>

                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="text-[10px] text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0 cursor-help">
                                          {job.timeElapsed || formatShortDate(job.createdAt)}
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <p>{formatFullDateTime(job.createdAt)}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </div>
                                  <div className="bg-slate-50 dark:bg-slate-800/50 p-2 rounded border border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                                    <div><span className="font-semibold text-emerald-700 dark:text-emerald-400">[{job.serviceName || "ทั่วไป"}]</span> {job.issue || "-"}</div>

                                    {/* 🌟 Add estimatedPrice display here for Main Board Jobs */}
                                    {job.estimatedPrice && (
                                      <div className="text-blue-600 dark:text-blue-400 font-medium">ประเมิน: ฿{job.estimatedPrice.toLocaleString()}</div>
                                    )}

                                    {(job.serialNumber || job.imei) && (
                                      <div className="flex flex-col gap-0.5 mt-1 pt-1.5 border-t border-slate-200/60 dark:border-slate-700/60 text-[10px] text-slate-500 dark:text-slate-400">
                                        {job.serialNumber && <div className="flex items-center gap-1.5">S/N: {job.serialNumber}</div>}
                                        {job.imei && <div className="flex items-center gap-1.5">IMEI: {job.imei}</div>}
                                      </div>
                                    )}
                                  </div>
                                </CardContent>
                                <CardFooter className="p-3 pt-0 flex gap-2">
                                  <Button
                                    onClick={() => {
                                      if (locked) return
                                      if (job.status === "REPAIRED") {
                                        setJobToWarranty(job.id)
                                      } else {
                                        moveJob(job.id, job.status)
                                      }
                                    }}
                                    disabled={locked}
                                    className="w-full text-xs h-8 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 hover:text-emerald-700 dark:hover:text-emerald-400 hover:border-emerald-300 dark:hover:border-emerald-700/50"
                                  >
                                    {job.status === "PENDING" && "รับเครื่องเข้าคิว"}
                                    {job.status === "WAITING" && "เริ่มลงมือซ่อม"}
                                    {job.status === "PROCESSING" && "ซ่อมเสร็จแล้ว"}
                                    {job.status === "REPAIRED" && "ลูกค้ามารับแล้ว (จบงาน)"}
                                  </Button>
                                </CardFooter>
                              </Card>
                            )
                          })
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <QueueDetailDialog
          job={jobToViewData}
          open={!!jobToViewData}
          onOpenChange={(open) => { if (!open) setJobToView(null) }}
          onSave={async (jobId, data) => {
            const updatedData = {
              estimatedPrice: data.estimatedPrice ? parseFloat(data.estimatedPrice) : null,
              serialNumber: data.serialNumber,
              imei: data.imei
            };
            await updateJobMutation.mutateAsync({ id: jobId, status: jobToViewData!.status, data: updatedData });
            toast({ title: "💾 บันทึกข้อมูลสำเร็จ", description: `อัปเดตรายละเอียดคิวเรียบร้อยแล้ว` });
            setJobToView(null);
          }}
          onUpdateJobInStore={(updatedJob) => {
            queryClient.setQueryData(queryKeys.queues.list(shopId), (old: RepairJob[]) => {
              return old?.map((job) => job.id === updatedJob.id ? { ...job, ...updatedJob } : job)
            })
          }}
        />

        <Dialog open={!!jobToWarrantyData} onOpenChange={(open) => !open && setJobToWarranty(null)}>
          <DialogContent className="dark:bg-slate-900 dark:border-slate-800 sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle className="text-emerald-600 dark:text-emerald-500 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5" /> ยืนยันจบงาน?
              </DialogTitle>
              <DialogDescription className="text-base text-slate-700 dark:text-slate-300 pt-3 space-y-2">
                <p>งานที่จบแล้วจะถูกย้ายไปอยู่ใน <strong>คลังประกัน</strong></p>
                <p className="text-sm text-slate-500">หมายถึงลูกค้ารับเครื่อง และคุณได้รับเงินเรียบร้อยแล้ว</p>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-4 gap-2">
              <Button variant="outline" onClick={() => setJobToWarranty(null)}>ยกเลิก</Button>
              <Button
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => {
                  if (jobToWarrantyData && !isJobLocked(jobToWarrantyData)) {
                    moveJob(jobToWarrantyData.id, jobToWarrantyData.status)
                    setJobToWarranty(null)
                  }
                }}
                disabled={jobToWarrantyData ? isJobLocked(jobToWarrantyData) : false}
              >
                {jobToWarrantyData && isJobLocked(jobToWarrantyData) ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : null}
                ยืนยันจบงาน
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!jobToCancelData} onOpenChange={(open) => {
          if (!open) { setJobToCancel(null); setCancelReason(""); }
        }}>
          <DialogContent className="sm:max-w-[450px] dark:bg-slate-900 dark:border-slate-800">
            <DialogHeader>
              <DialogTitle className="text-rose-600 dark:text-rose-500 flex items-center gap-2 text-lg">
                <AlertCircle className="h-5 w-5" /> ยืนยันการยกเลิกงาน
              </DialogTitle>
              <DialogDescription className="pt-2 text-slate-600 dark:text-slate-400">
                คุณกำลังจะยกเลิกคิว <span className="font-bold text-slate-800 dark:text-slate-200">{jobToCancelData?.jobRef}</span> ของคุณ <span className="font-medium text-slate-800 dark:text-slate-200">{jobToCancelData?.customerName}</span>
                <br className="mb-2" />กรุณาระบุเหตุผลในการยกเลิก เพื่อเก็บเป็นสถิติ:
              </DialogDescription>
            </DialogHeader>

            <div className="py-2">
              <RadioGroup value={cancelReason} onValueChange={(val) => setCancelReason(val as CancelReason)} className="flex flex-col gap-3">
                <div className="flex items-center space-x-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" onClick={() => setCancelReason("CUSTOMER_CANCEL")}>
                  <RadioGroupItem value="CUSTOMER_CANCEL" id="r1" disabled={updateJobMutation.isPending} />
                  <Label htmlFor="r1" className="cursor-pointer flex-1 font-medium text-slate-700 dark:text-slate-300">ลูกค้าเปลี่ยนใจ / ไม่ซ่อมแล้ว</Label>
                </div>
                {jobToCancelData?.status !== "PROCESSING" && (
                  <div className="flex items-center space-x-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" onClick={() => setCancelReason("NO_SHOW")}>
                    <RadioGroupItem value="NO_SHOW" id="r2" disabled={updateJobMutation.isPending} />
                    <Label htmlFor="r2" className="cursor-pointer flex-1 font-medium text-slate-700 dark:text-slate-300">ลูกค้าไม่มาส่งเครื่องตามนัด</Label>
                  </div>
                )}
                <div className="flex items-center space-x-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" onClick={() => setCancelReason("UNREPAIRABLE")}>
                  <RadioGroupItem value="UNREPAIRABLE" id="r3" disabled={updateJobMutation.isPending} />
                  <Label htmlFor="r3" className="cursor-pointer flex-1 font-medium text-slate-700 dark:text-slate-300">เครื่องซ่อมไม่ได้ / ไม่คุ้ม</Label>
                </div>
                <div className="flex items-center space-x-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" onClick={() => setCancelReason("NO_PARTS")}>
                  <RadioGroupItem value="NO_PARTS" id="r4" disabled={updateJobMutation.isPending} />
                  <Label htmlFor="r4" className="cursor-pointer flex-1 font-medium text-slate-700 dark:text-slate-300">ไม่มีอะไหล่</Label>
                </div>
              </RadioGroup>
            </div>

            <DialogFooter className="gap-3 mt-4 flex flex-row justify-end">
              <Button variant="outline" className="flex-1 sm:flex-none dark:border-slate-700 dark:hover:bg-slate-800 dark:text-slate-300" onClick={() => { setJobToCancel(null); setCancelReason("") }} disabled={updateJobMutation.isPending}>
                ปิดหน้าต่าง
              </Button>
              <Button variant="destructive" className="flex-1 sm:flex-none bg-rose-600 hover:bg-rose-700 dark:bg-rose-700 dark:hover:bg-rose-600" onClick={confirmCancelJob} disabled={!cancelReason || updateJobMutation.isPending}>
                {updateJobMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                ยืนยันการยกเลิกคิว
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={isConfirmEmptyOpen} onOpenChange={setIsConfirmEmptyOpen}>
          <DialogContent className="dark:bg-slate-900 dark:border-slate-800">
            <DialogHeader>
              <DialogTitle className="dark:text-slate-100">ล้างถังขยะใช่ไหม?</DialogTitle>
              <DialogDescription className="dark:text-slate-400">ล้างงานในถังขยะทั้งหมด...</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" className="dark:border-slate-700 dark:hover:bg-slate-800 dark:text-slate-300" onClick={() => setIsConfirmEmptyOpen(false)} disabled={emptyTrashMutation.isPending}>ยกเลิก</Button>
              <Button variant="destructive" className="dark:bg-rose-700 dark:hover:bg-rose-600" onClick={confirmEmptyTrash} disabled={emptyTrashMutation.isPending}>
                {emptyTrashMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} ล้าง
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!jobToDeleteData} onOpenChange={(open) => !open && setJobToDelete(null)}>
          <DialogContent className="dark:bg-slate-900 dark:border-slate-800">
            <DialogHeader>
              <DialogTitle className="text-rose-600 dark:text-rose-500">ลบงานใช่ไหม?</DialogTitle>
              <DialogDescription>งาน <span className="font-bold">{jobToDeleteData?.jobRef}</span> กำลังจะถูกลบ</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setJobToDelete(null)} disabled={deleteMutation.isPending}>ยกเลิก</Button>
              <Button variant="destructive" onClick={confirmDeletePermanently} disabled={deleteMutation.isPending}>
                {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : "ลบ"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!galleryJob} onOpenChange={(open) => !open && setGalleryJob(null)}>
          <DialogContent className="sm:max-w-md bg-transparent border-none shadow-none p-0 overflow-hidden [&>button]:hidden">
            <DialogHeader className="sr-only">
              <DialogTitle>แกลลอรี่รูปภาพ</DialogTitle>
            </DialogHeader>

            <div className="bg-slate-950/90 backdrop-blur-xl p-5 rounded-2xl relative border border-slate-800/50 shadow-2xl">
              <button
                onClick={() => setGalleryJob(null)}
                className="absolute top-4 right-4 text-slate-400 bg-slate-800/50 rounded-full p-1.5 hover:bg-slate-800 hover:text-white transition-colors z-10"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="text-white font-medium mb-4 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-emerald-400" /> รูปภาพเครื่อง {galleryJob?.jobRef}
              </h3>

              <div className="grid grid-cols-2 gap-3 overflow-y-auto max-h-[60vh] pr-1 custom-scrollbar">
                {galleryJob?.images?.map((url, idx) => (
                  <div
                    key={idx}
                    className="aspect-square rounded-xl overflow-hidden relative bg-slate-800 border border-slate-700/50 group cursor-pointer"
                    onClick={() => setExpandedImage(url)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt="queue-image"
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                    />

                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
                      <ZoomIn className="w-8 h-8 text-white/80 drop-shadow-lg" />
                    </div>

                    <div className="absolute bottom-0 left-0 right-0 bg-black/60 p-1.5 text-[10px] text-white text-center backdrop-blur-sm pointer-events-none">
                      {extractUploadDateFromUrl(url)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex justify-end border-t border-slate-800/50 pt-4">
                <Button
                  className="bg-emerald-600 hover:bg-emerald-700 text-white w-full sm:w-auto"
                  onClick={() => {
                    setJobToView(galleryJob?.id || null);
                    setGalleryJob(null);
                  }}
                >
                  <ClipboardList className="w-4 h-4 mr-2" /> จัดการรูปเพิ่มเติม
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog
          open={!!expandedImage}
          onOpenChange={(open) => {
            if (!open) {
              setExpandedImage(null);
              setIsZoomed(false);
            }
          }}
        >
          <DialogContent className="max-w-5xl w-[95vw] h-[90vh] bg-black/95 border-slate-800 p-0 overflow-hidden flex flex-col z-[100] [&>button]:hidden">
            <DialogHeader className="sr-only">
              <DialogTitle>แสดงรูปภาพขนาดใหญ่</DialogTitle>
            </DialogHeader>

            <div className="p-3 flex items-center justify-between border-b border-white/10 shrink-0">
              <span className="text-white/90 text-sm font-medium pl-2">
                <CalendarClock className="w-4 h-4 inline-block mr-2 text-emerald-400" />
                อัปโหลดเมื่อ: {expandedImage ? extractUploadDateFromUrl(expandedImage) : ''}
              </span>
              <button
                onClick={() => { setExpandedImage(null); setIsZoomed(false); }}
                className="text-white/70 hover:text-white bg-white/10 hover:bg-white/20 rounded-full p-1.5 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className={`flex-1 overflow-auto flex p-2 custom-scrollbar ${isZoomed ? 'items-start justify-start cursor-zoom-out' : 'items-center justify-center cursor-zoom-in'}`}
              onClick={() => setIsZoomed(!isZoomed)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={expandedImage || ""}
                alt="expanded"
                className={`${isZoomed ? 'w-[250%] sm:w-auto h-auto max-w-none' : 'w-full h-full object-contain'} rounded-md transition-all duration-300`}
              />
            </div>
          </DialogContent>
        </Dialog>

      </div>
    </TooltipProvider>
  )
}