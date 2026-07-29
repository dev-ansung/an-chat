import { Route, Routes } from "react-router-dom"
import { Toaster } from "@/components/ui/sonner"
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar"
import { ConversationSidebar } from "@/components/chat/conversation-sidebar"
import { ThemeToggle } from "@/components/theme-toggle"
import Home from "@/pages/Home"
import Conversation from "@/pages/Conversation"

function App() {
  return (
    <SidebarProvider>
      <ConversationSidebar />
      <SidebarInset>
        <div className="absolute top-3 left-3 z-10 md:hidden">
          <SidebarTrigger />
        </div>
        <div className="absolute top-3 right-3 z-10">
          <ThemeToggle />
        </div>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:conversationId" element={<Conversation />} />
        </Routes>
      </SidebarInset>
      <Toaster />
    </SidebarProvider>
  )
}

export default App
