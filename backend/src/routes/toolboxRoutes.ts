import express, { Router, Request, Response } from 'express';
import db from '../models/database';

const router = Router();

// 获取所有工具
router.get('/tools', (_req: Request, res: Response) => {
  try {
    const tools = db.prepare('SELECT * FROM toolbox ORDER BY created_at DESC').all();
    res.json({ success: true, data: tools });
  } catch (error) {
    console.error('Failed to fetch toolbox tools:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch tools' });
  }
});

// 添加新工具
router.post('/tools', (req: Request, res: Response) => {
  try {
    const { name, description, icon, url, category, isExternal } = req.body;
    
    if (!name || !url) {
      return res.status(400).json({ 
        success: false, 
        error: 'Tool name and URL are required' 
      });
    }

    const stmt = db.prepare(`
      INSERT INTO toolbox (name, description, icon, url, category, isExternal, created_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now','localtime'))
    `);
    
    const result = stmt.run(name, description, icon, url, category, isExternal ? 1 : 0);
    
    const newTool = db.prepare('SELECT * FROM toolbox WHERE id = ?').get(result.lastInsertRowid);
    
    res.json({ success: true, data: newTool, message: 'Tool added successfully' });
  } catch (error) {
    console.error('Failed to add tool:', error);
    res.status(500).json({ success: false, error: 'Failed to add tool' });
  }
});

// 更新工具
router.put('/tools/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description, icon, url, category, isExternal } = req.body;
    
    if (!name || !url) {
      return res.status(400).json({ 
        success: false, 
        error: 'Tool name and URL are required' 
      });
    }

    const stmt = db.prepare(`
      UPDATE toolbox 
      SET name = ?, description = ?, icon = ?, url = ?, category = ?, isExternal = ?
      WHERE id = ?
    `);
    
    stmt.run(name, description, icon, url, category, isExternal ? 1 : 0, id);
    
    const updatedTool = db.prepare('SELECT * FROM toolbox WHERE id = ?').get(id);
    
    res.json({ success: true, data: updatedTool, message: 'Tool updated successfully' });
  } catch (error) {
    console.error('Failed to update tool:', error);
    res.status(500).json({ success: false, error: 'Failed to update tool' });
  }
});

// 删除工具
router.delete('/tools/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    db.prepare('DELETE FROM toolbox WHERE id = ?').run(id);
    
    res.json({ success: true, message: 'Tool deleted successfully' });
  } catch (error) {
    console.error('Failed to delete tool:', error);
    res.status(500).json({ success: false, error: 'Failed to delete tool' });
  }
});

export default router;
