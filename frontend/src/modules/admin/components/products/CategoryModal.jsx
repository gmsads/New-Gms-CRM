import React, { useState } from 'react';
import { m, LazyMotion, domAnimation, AnimatePresence } from 'framer-motion';
import { X, CheckCircle2, Layers, Tag, Trash2, Power } from 'lucide-react';
import useApi from '../../../../hooks/useApi';

export default function CategoryModal({ isOpen, onClose, onSuccess, categories = [] }) {
  const [loading, setLoading] = useState(false);
  const [actionId, setActionId] = useState(null);
  const [categoryToDelete, setCategoryToDelete] = useState(null);
  const { request } = useApi();

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    status: 'Active'
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) return alert('Category Name is required.');
    
    setLoading(true);
    try {
      const res = await request('POST', '/products/categories', formData);
      if (res.success) {
        setFormData({ name: '', description: '', status: 'Active' });
        onSuccess();
      } else {
        alert(res.message || 'Failed to create category');
      }
    } catch (err) {
      alert(err.message || 'Error saving category');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async (category) => {
    setActionId(category._id);
    const newStatus = category.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const res = await request('PATCH', `/products/categories/${category._id}/status`, { status: newStatus });
      if (res.success) {
        onSuccess(); // Refresh the list
      } else {
        alert(res.message || 'Failed to update category status');
      }
    } catch (err) {
      alert('Error updating category status');
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = (category) => {
    setCategoryToDelete(category);
  };

  const confirmDeleteCategory = async () => {
    if (!categoryToDelete) return;
    setActionId(categoryToDelete._id);
    try {
      const res = await request('DELETE', `/products/categories/${categoryToDelete._id}`);
      if (res.success) {
        setCategoryToDelete(null);
        onSuccess(); // Refresh the list
      } else {
        alert(res.message || 'Failed to delete category');
      }
    } catch (err) {
      alert(err.message || 'Error deleting category. It might be linked to active products.');
    } finally {
      setActionId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <LazyMotion features={domAnimation}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 modal-backdrop">
        <m.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white w-full max-w-4xl rounded-2xl sm:rounded-3xl shadow-2xl overflow-y-auto md:overflow-hidden flex flex-col md:flex-row max-h-[96dvh] md:h-[600px] md:max-h-[90vh]"
        >
        {/* Left Column: List Categories */}
        <div className="w-full md:w-1/2 shrink-0 md:shrink bg-slate-50 border-r border-slate-100 flex flex-col md:min-h-0">
          <div className="px-4 py-3 md:px-6 md:py-5 border-b border-slate-200 flex justify-between items-center bg-white">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-indigo-100 rounded-xl text-indigo-600">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">Existing Categories</h2>
                <p className="text-xs text-slate-500 font-medium">{categories.length} total categories</p>
              </div>
            </div>
            <button onClick={onClose} aria-label="Close" className="md:hidden p-2 hover:bg-slate-200 rounded-full transition-colors">
              <X className="h-5 w-5 text-slate-500" />
            </button>
          </div>
          
          <div className="max-h-[38dvh] md:max-h-none md:flex-1 overflow-y-auto p-4 space-y-2">
            {categories.length === 0 ? (
              <div className="text-center py-10 text-slate-500 text-sm font-medium">
                No categories found. Create one to get started.
              </div>
            ) : (
              categories.map(c => (
                <div key={c._id} className={`p-4 bg-white border ${c.status === 'Inactive' ? 'border-slate-100 opacity-75' : 'border-slate-200'} rounded-xl shadow-sm hover:border-indigo-300 transition-colors flex flex-col gap-3`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className={`font-bold break-words ${c.status === 'Inactive' ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{c.name}</p>
                      {c.description && <p className="text-xs text-slate-500 mt-1">{c.description}</p>}
                    </div>
                    <span className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-wider ${c.status === 'Active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {c.status}
                    </span>
                  </div>
                  
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button 
                      onClick={() => handleToggleStatus(c)}
                      disabled={actionId === c._id}
                      className={`p-1.5 rounded-lg flex items-center justify-center transition-colors ${c.status === 'Active' ? 'hover:bg-amber-100 text-amber-600' : 'hover:bg-emerald-100 text-emerald-600'}`}
                      title={c.status === 'Active' ? 'Deactivate Category' : 'Activate Category'}
                    >
                      <Power className="h-4 w-4" />
                    </button>
                    <button 
                      onClick={() => handleDelete(c)}
                      disabled={actionId === c._id}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100 flex items-center justify-center transition-colors"
                      title="Delete Category"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Column: Add Category Form */}
        <div className="w-full md:w-1/2 shrink-0 md:shrink flex flex-col bg-white md:min-h-0">
          <div className="px-4 py-3 md:px-6 md:py-5 border-y md:border-t-0 border-slate-100 flex justify-between items-center">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Tag className="h-5 w-5 text-slate-400" /> Add New Category
            </h2>
            <button onClick={onClose} className="hidden md:block p-2 hover:bg-slate-200 rounded-full transition-colors">
              <X className="h-5 w-5 text-slate-500" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 md:p-6 space-y-5 md:flex-1 md:overflow-y-auto">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Category Name *</label>
              <input 
                type="text" 
                placeholder="e.g. Sign Boards"
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Description</label>
              <textarea 
                rows={3}
                placeholder="Brief description of this category..."
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
              />
            </div>
            
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Status</label>
              <select 
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                value={formData.status}
                onChange={e => setFormData({ ...formData, status: e.target.value })}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <div className="md:pt-6">
              <button 
                type="submit" 
                disabled={loading} 
                className="w-full px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-lg shadow-indigo-200 transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <div className="h-5 w-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <CheckCircle2 className="h-5 w-5" />
                )}
                {loading ? 'Saving...' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
        </m.div>
      </div>

      {categoryToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 animate-in fade-in modal-backdrop">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-3 bg-rose-50 rounded-xl">
                <Trash2 className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Confirm Category Deletion</h3>
            </div>
            <p className="text-slate-600 text-sm">
              Are you sure you want to delete the category <strong className="text-slate-900">{categoryToDelete.name}</strong>? Make sure no products are linked to this category before deleting.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCategoryToDelete(null)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteCategory}
                disabled={actionId === categoryToDelete._id}
                className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-sm cursor-pointer disabled:opacity-50"
              >
                {actionId === categoryToDelete._id ? 'Deleting...' : 'Delete Category'}
              </button>
            </div>
          </div>
        </div>
      )}
    </LazyMotion>
  );
}
