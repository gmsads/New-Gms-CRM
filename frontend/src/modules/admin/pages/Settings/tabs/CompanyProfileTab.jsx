import React from 'react';
import BrandPictures from './BrandPictures';

const CompanyProfileTab = ({ formData, setFormData, saved, onSave, saving }) => {
  const handleChange = (e) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  return (
    <div className="space-y-8 animate-in fade-in">
      <h2 className="text-xl font-bold text-slate-900 border-b pb-4">Company Profile</h2>
      
      {/* Basic Info */}
      <div>
        <h3 className="font-bold text-slate-700 mb-4 text-sm uppercase tracking-wider">Basic Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Company Name</label>
            <input name="companyName" value={formData.companyName} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Contact Email</label>
            <input name="contactEmail" value={formData.contactEmail} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Contact Phone</label>
            <input name="contactPhone" value={formData.contactPhone} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Alternate Phone</label>
            <input name="alternateMobile" value={formData.alternateMobile || ''} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Website</label>
            <input name="website" value={formData.website} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
        </div>
      </div>

      {/* Address */}
      <div>
        <h3 className="font-bold text-slate-700 mb-4 text-sm uppercase tracking-wider border-b pb-2">Address</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-3">
            <label className="block text-xs font-bold text-slate-700 mb-1">Full Address Line</label>
            <input name="address" value={formData.address} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">City</label>
            <input name="city" value={formData.city || ''} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">State</label>
            <input name="state" value={formData.state || ''} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Pincode</label>
            <input name="pincode" value={formData.pincode || ''} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600" />
          </div>
        </div>
      </div>

      {/* Registration */}
      <div>
        <h3 className="font-bold text-slate-700 mb-4 text-sm uppercase tracking-wider border-b pb-2">Registration Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">GSTIN</label>
            <input name="gstin" value={formData.gstin} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600 uppercase font-mono" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">PAN Number</label>
            <input name="panNumber" value={formData.panNumber} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600 uppercase font-mono" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Company Reg. Number</label>
            <input name="regNumber" value={formData.regNumber} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600 font-mono" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">CIN</label>
            <input name="cin" value={formData.cin || ''} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600 uppercase font-mono" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">MSME / Udyam</label>
            <input name="msme" value={formData.msme || ''} onChange={handleChange} className="h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-indigo-600 uppercase font-mono" />
          </div>
        </div>
      </div>

      <BrandPictures formData={formData} setFormData={setFormData} saved={saved} onSave={onSave} saving={saving} />
    </div>
  );
};

export default CompanyProfileTab;
