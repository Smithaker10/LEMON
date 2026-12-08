import { StateCreator } from 'zustand';
import { AppState, DisputesSlice } from '../types';
import { DisputeRecord } from '../../types';
import { saveRecordToCloud, verifyJobPaymentInCloud } from '../../services/cloudSync';

const INITIAL_DISPUTES: DisputeRecord[] = [
  {
    id: 'disp-01',
    ticketId: 'TICKET-784102',
    jobId: '10101',
    jobTitle: 'રાજ મિસ્ત્રી અને પ્લાસ્ટર કામ (Raj Mistri Construction)',
    company: 'શિવાલય ઇન્ફ્રાસ્ટ્રક્ચર',
    workerId: 'worker-001',
    workerName: 'રમેશભાઈ પરમાર (Ramesh P.)',
    workerPhone: '98250 11223',
    category: 'અધૂરું વેતન (Partial Wage Payment)',
    disputedAmount: 400,
    statement: 'કામ પૂરું કર્યા પછી શેઠે ₹1200 માંથી ₹800 જ આપ્યા અને ₹400 બાકી રાખ્યા છે.',
    status: 'open',
    createdAt: 'આજે સવારે ૧૦:૩૦'
  }
];

export const createDisputesSlice: StateCreator<AppState, [], [], DisputesSlice> = (set, get) => ({
  disputes: INITIAL_DISPUTES,
  jobPaymentRequests: [],

  verifyJobPaymentRequestByAdmin: async (paymentReqId: string, status: 'verified' | 'failed', reason?: string) => {
    const target = get().jobPaymentRequests.find((r) => r.id === paymentReqId || r.jobId === paymentReqId);
    if (!target) return false;
    const updated = await verifyJobPaymentInCloud(target, status, reason);
    if (!updated) return false;
    set((state) => ({
      jobPaymentRequests: state.jobPaymentRequests.map((r) => (r.id === updated.id ? updated : r))
    }));
    return true;
  },

  approveJobPayment: (jobId: string) => {
    set((state) => {
      const updated = state.jobs.map((job) =>
        job.id === jobId
          ? {
              ...job,
              paymentStatus: 'paid' as const,
              adminApproved: true,
              timeline: [
                ...job.timeline,
                {
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  event: 'એડમિન દ્વારા ચુકવણી મંજૂર કરાઈ (Payment Approved by Admin)'
                }
              ]
            }
          : job
      );
      const target = updated.find((j) => j.id === jobId);
      if (target) saveRecordToCloud('jobs', target);
      return { jobs: updated };
    });
  },

  cancelJobByAdmin: (jobId: string, reason?: string) => {
    set((state) => {
      const updated = state.jobs.map((job) =>
        job.id === jobId
          ? {
              ...job,
              status: 'cancelled' as const,
              paymentStatus: 'rejected' as const,
              adminApproved: false,
              cancellationReason:
                reason || 'ચુકવણી ના મળવાથી અથવા અમાન્ય વિગતોને લીધે એડમિન દ્વારા કામ રદ કરવામાં આવ્યું છે.',
              timeline: [
                ...job.timeline,
                {
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  event: `કામ રદ: ${reason || 'પેમેન્ટ બાકી / અમાન્ય'}`
                }
              ]
            }
          : job
      );
      const target = updated.find((j) => j.id === jobId);
      if (target) saveRecordToCloud('jobs', target);
      return { jobs: updated };
    });
  },

  addDispute: (disputeData) => {
    const newDispute: DisputeRecord = {
      ...disputeData,
      id: `disp-${Date.now()}`,
      createdAt: new Date().toLocaleString()
    };
    saveRecordToCloud('disputes', newDispute);
    set((state) => ({ disputes: [newDispute, ...state.disputes] }));
  }
});
