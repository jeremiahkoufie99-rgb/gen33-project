export const memberEligibilityError = (member) => {
  if (!member || !member.isActive) return 'Member is not active.';
  if (member.identityVerificationStatus !== 'verified') return 'Member identity verification must be completed first.';
  if (member.identityVerificationExpiresAt && member.identityVerificationExpiresAt <= new Date()) {
    return 'Member identity verification has expired and must be renewed.';
  }
  if (member.phoneVerified !== true) return 'Member phone number must be verified first.';
  if (member.verificationStatus !== 'verified') return 'Member administrator review must be completed first.';
  if (member.approvalStatus !== 'approved') return 'Member must be approved before joining contribution activities.';
  if (member.agreement?.status !== 'accepted' || !member.agreement.acceptedAt) {
    return 'Member must accept the current digital Susu agreement first.';
  }
  if (member.agreement.terms?.requiresGuarantor
    && (member.guarantor?.acceptanceStatus !== 'accepted' || member.guarantor?.applicationStatus !== 'approved')) {
    return 'An accepted and approved guarantor is required.';
  }
  if (member.agreement.terms?.securityDepositRequired
    && (member.securityDeposit?.status !== 'held'
      || Number(member.securityDeposit.amountHeld || 0) < member.agreement.terms.securityDepositAmount)) {
    return 'The agreed security deposit must be recorded and verified first.';
  }
  return null;
};